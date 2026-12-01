create schema pocko_private;
revoke all on schema pocko_private from public, anon, authenticated;
grant usage on schema pocko_private to authenticated;

create table pocko_private.workspaces (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{"profile":null,"accounts":[],"transactions":[],"reviews":[],"debts":[],"goals":[],"categoryBudgets":[],"cycles":[],"reminders":[],"reconciliations":[]}'
);

create table pocko_private.commands (
  owner_id uuid not null references pocko_private.workspaces(owner_id) on delete cascade,
  id uuid not null,
  body jsonb not null,
  primary key (owner_id, id)
);

-- A financial posting stores its balanced debit/credit pair in one row.
create table pocko_private.postings (
  owner_id uuid not null,
  id uuid not null,
  day date not null,
  debit text not null,
  credit text not null,
  amount bigint not null check (amount > 0 and amount <= 200000000000),
  check (debit <> credit),
  primary key (owner_id, id),
  foreign key (owner_id, id) references pocko_private.commands(owner_id, id) on delete cascade
);
create index pocko_postings_owner_day on pocko_private.postings(owner_id, day);

create table pocko_private.allocations (
  owner_id uuid not null,
  command_id uuid not null,
  day date not null,
  bucket text not null check (bucket in ('savings', 'flex', 'goal')),
  delta bigint not null check (delta <> 0),
  reason text not null check (reason in ('review','recovery','expense','refund','reversal','contribution','release')),
  goal_id uuid,
  check ((bucket = 'goal') = (goal_id is not null)),
  primary key (owner_id, command_id, bucket),
  foreign key (owner_id, command_id) references pocko_private.commands(owner_id, id) on delete cascade
);
create index pocko_allocations_owner_day on pocko_private.allocations(owner_id, day);

alter table pocko_private.workspaces enable row level security;
alter table pocko_private.commands enable row level security;
alter table pocko_private.postings enable row level security;
alter table pocko_private.allocations enable row level security;
revoke all on all tables in schema pocko_private from public, anon, authenticated;

create function pocko_private.empty_state() returns jsonb
language sql immutable set search_path = '' as $$
  select '{"profile":null,"accounts":[],"transactions":[],"reviews":[],"debts":[],"goals":[],"categoryBudgets":[],"cycles":[],"reminders":[],"reconciliations":[]}'::jsonb
$$;

create function pocko_private.replace_entity(items jsonb, id text, item jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(case when value->>'id'=id then item else value end), '[]'::jsonb)
    from jsonb_array_elements(items)
$$;

create function pocko_private.account_balance(owner uuid, account text, through date default null) returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(case when debit=account then amount when credit=account then -amount else 0 end), 0)::bigint
    from pocko_private.postings where owner_id=owner and (through is null or day <= through)
$$;

create function pocko_private.allocation_balance(owner uuid, target text default null, through date default null) returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(delta),0)::bigint from pocko_private.allocations
    where owner_id=owner and (target is null or bucket=target) and (through is null or day <= through)
$$;

create function pocko_private.liquidity(owner uuid, records jsonb, through date default null) returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(case when account->>'kind'='credit' then least(0,balance) else balance end),0)::bigint
      - pocko_private.allocation_balance(owner, null, through)
    from jsonb_array_elements(records->'accounts') account
    cross join lateral (select pocko_private.account_balance(owner, account->>'id', through) balance) calc
$$;

create function pocko_private.snapshot_impl() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare owner uuid := auth.uid(); records jsonb;
begin
  if owner is null then raise exception 'Sign in first.'; end if;
  select state into records from pocko_private.workspaces where owner_id = owner;
  records := coalesce(records,pocko_private.empty_state());
  records := jsonb_set(records, '{accounts}', (
    select coalesce(jsonb_agg(account || jsonb_build_object('balance',pocko_private.account_balance(owner, account->>'id'))),'[]'::jsonb)
    from jsonb_array_elements(records->'accounts') account
  ));
  return jsonb_set(records,'{allocations}',(
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',command_id::text||':'||bucket,'date',day,'bucket',bucket,
      'delta',delta,'reason',reason,'goalId',goal_id,'referenceId',command_id)) order by day desc, command_id, bucket),'[]'::jsonb)
      from pocko_private.allocations where owner_id=owner
  ));
end;
$$;

create function public.pocko_snapshot() returns jsonb
language sql stable set search_path = '' as $$ select pocko_private.snapshot_impl() $$;

create function pocko_private.add_allocation(owner uuid, command uuid, effective date, target text, change bigint, why text, goal uuid default null)
returns void language plpgsql set search_path = '' as $$
begin
  if change <> 0 then
    insert into pocko_private.allocations values (owner,command,effective,target,change,why,goal);
  end if;
end;
$$;

create function pocko_private.command_impl(p_command jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid(); request_id uuid; kind text; today date := (now() at time zone 'Asia/Kolkata')::date;
  effective date; records jsonb; previous jsonb; account jsonb; payee jsonb; item jsonb;
  account_id text; payee_id text; debt_id text; original_id text; label text; category text; direction text; method text;
  spending_source text; memo text; amount bigint; opened bigint; target bigint; existing_balance bigint;
  debit text; credit text; posting_amount bigint; entry jsonb; event_type text;
  reserve bigint; available_before bigint; available_after bigint; restored bigint;
  limit_today bigint; spent bigint; funded bigint; unused bigint; savings bigint; flex bigint; shortfall bigint; recovery bigint;
  due date; start_date date; end_date date; active_cycle jsonb; cycle_used bigint; split int; spent_before bigint;
  funding_source text; goal_id text; refund_total bigint;
begin
  if owner is null then raise exception 'Sign in first.'; end if;
  if jsonb_typeof(p_command) <> 'object' or p_command->>'id' is null or p_command->>'type' is null then raise exception 'Invalid command.'; end if;
  request_id := (p_command->>'id')::uuid;
  kind := p_command->>'type';
  memo := btrim(coalesce(p_command->>'note',''));
  if length(memo) > 300 then raise exception 'The note is too long.'; end if;
  if p_command ? 'date' then
    if coalesce(p_command->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose a valid date.'; end if;
    effective := (p_command->>'date')::date;
    if effective < date '1900-01-01' or (effective > today and kind <> 'reminder') then raise exception 'Choose an allowed date.'; end if;
  end if;
  if p_command ? 'amount' then
    if jsonb_typeof(p_command->'amount') <> 'number' or coalesce(p_command->>'amount','') !~ '^\d+$' then raise exception 'Use integer paise.'; end if;
    amount := (p_command->>'amount')::bigint;
    if amount <= 0 or amount > 100000000000 then raise exception 'Enter a positive amount within the supported range.'; end if;
  end if;
  if p_command->>'dueDate' is not null then
    if (p_command->>'dueDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Enter a valid due date.'; end if;
    due := (p_command->>'dueDate')::date;
    if due not between date '1900-01-01' and date '9999-12-31' then raise exception 'Enter a valid due date.'; end if;
  end if;

  insert into pocko_private.workspaces(owner_id) values(owner) on conflict do nothing;
  select state into records from pocko_private.workspaces where owner_id=owner for update;
  select body into previous from pocko_private.commands where owner_id=owner and id=request_id;
  if found then
    if previous <> p_command then raise exception 'That entry was already saved with different details.'; end if;
    return pocko_private.snapshot_impl();
  end if;
  if records->'profile' = 'null'::jsonb and kind <> 'profile' then raise exception 'Complete your profile first.'; end if;
  insert into pocko_private.commands values (owner,request_id,p_command);
  available_before := pocko_private.liquidity(owner, records);

  if p_command ? 'accountId' then
    account_id := (p_command->>'accountId')::uuid::text;
    select value into account from jsonb_array_elements(records->'accounts') where value->>'id'=account_id;
    if not found then raise exception 'Choose an existing account.'; end if;
  end if;
  if p_command ? 'toAccountId' then
    payee_id := (p_command->>'toAccountId')::uuid::text;
    select value into payee from jsonb_array_elements(records->'accounts') where value->>'id'=payee_id;
    if not found then raise exception 'Choose an existing destination account.'; end if;
  end if;
  if kind = any(array['account','expense','income','transfer','card-payment','review','debt','settle','refund','reverse','reconcile','contribute','release','reminder']) and effective is null then raise exception 'Choose a date.'; end if;
  if kind = any(array['expense','income','transfer','card-payment','debt','settle','refund','contribute','release']) and amount is null then raise exception 'Enter an amount.'; end if;
  if kind = any(array['expense','income','transfer','card-payment','debt','settle','reconcile']) and account is null then raise exception 'Choose an existing account.'; end if;
  posting_amount := amount;
  entry := jsonb_strip_nulls(jsonb_build_object('id',request_id,'date',effective,'note',memo,'accountId',account_id,'toAccountId',payee_id));

  case kind
    when 'profile' then
      label := btrim(p_command->>'name');
      limit_today := (p_command->>'dailyBudget')::bigint;
      split := (p_command->>'savingsPercent')::int;
      if label is null or length(label) not between 1 and 80 or limit_today is null or limit_today not between 0 and 100000000000
        or split is null or split not between 0 and 100 or jsonb_typeof(p_command->'reminders') is distinct from 'boolean'
      then raise exception 'Check your profile details.'; end if;
      records := jsonb_set(records,'{profile}',jsonb_build_object('name',label,'dailyBudget',limit_today,'savingsPercent',split,'reminders',p_command->'reminders'));
    when 'account' then
      label := btrim(p_command->>'name');
      direction := p_command->>'kind';
      opened := (p_command->>'openingBalance')::bigint;
      if label is null or length(label) not between 1 and 80 or direction is null or direction not in ('bank','cash','credit') or opened is null
        or abs(opened) > 100000000000 or (direction='cash' and opened<0) or (direction='credit' and opened>0)
      then raise exception 'Check the opening balance and account details.'; end if;
      records := jsonb_set(records,'{accounts}', records->'accounts' || jsonb_build_array(jsonb_build_object(
        'id',request_id,'name',label,'kind',direction,'openingBalance',opened,'openingDate',effective)));
      if opened <> 0 then
        debit := case when opened > 0 then request_id::text else 'equity:opening' end;
        credit := case when opened > 0 then 'equity:opening' else request_id::text end;
        posting_amount := abs(opened);
      end if;
    when 'expense' then
      category := p_command->>'category'; method := p_command->>'method'; spending_source := p_command->>'source';
      if category is null or category not in ('Food & drink','Transport','Shopping','Bills','Health','Entertainment','Other')
        or method is null or method not in ('upi','cash','card','bank','other') or spending_source is null or spending_source not in ('flex','daily')
      then raise exception 'Check the category, payment method and funding source.'; end if;
      if method='upi' and account->>'kind'='cash' or method='cash' and account->>'kind'<>'cash' then raise exception 'Choose an account that matches the payment method.'; end if;
      if spending_source='flex' then
        if amount > pocko_private.allocation_balance(owner,'flex') then raise exception 'There is not enough in your Flex Wallet.'; end if;
        perform pocko_private.add_allocation(owner,request_id,effective,'flex',-amount,'expense');
      end if;
      debit := 'expense:'||category; credit := account_id; event_type := kind;
      entry := entry || jsonb_build_object('category',category,'method',method,'source',spending_source);
    when 'income' then
      if account->>'kind'='credit' then raise exception 'Choose a bank or cash account for income.'; end if;
      debit := account_id; credit := 'income'; event_type := kind;
    when 'transfer', 'card-payment' then
      if payee is null or account_id=payee_id or account->>'kind'='credit' then raise exception 'Choose a valid source and destination account.'; end if;
      if kind='card-payment' then
        if payee->>'kind'<>'credit' or amount > -pocko_private.account_balance(owner,payee_id) then raise exception 'The card payment exceeds the balance due or needs a credit card.'; end if;
      elsif payee->>'kind'='credit' then raise exception 'Use Card payment to pay a credit card.'; end if;
      debit := payee_id; credit := account_id; event_type := kind;
    when 'debt' then
      label := btrim(p_command->>'person'); direction := p_command->>'direction';
      if account->>'kind'='credit' or label is null or length(label) not between 1 and 80 or direction is null or direction not in ('lent','borrowed')
        or due < effective then raise exception 'Check the person, account and due date.'; end if;
      debt_id := request_id::text;
      records := jsonb_set(records,'{debts}',jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id',request_id,'person',label,'direction',direction,
        'amount',amount,'remaining',amount,'date',effective,'dueDate',due,'note',memo))) || (records->'debts'));
      if direction='lent' then debit := 'debt:'||debt_id; credit := account_id; event_type := 'lend';
      else debit := account_id; credit := 'debt:'||debt_id; event_type := 'borrow'; end if;
      entry := entry || jsonb_build_object('debtId',debt_id);
    when 'settle' then
      debt_id := (p_command->>'debtId')::uuid::text;
      select value into item from jsonb_array_elements(records->'debts') where value->>'id'=debt_id;
      if item is null or account->>'kind'='credit' or amount > (item->>'remaining')::bigint or effective < (item->>'date')::date
      then raise exception 'Check the repayment account, amount and date.'; end if;
      target := (item->>'remaining')::bigint - amount;
      records := jsonb_set(records,'{debts}',pocko_private.replace_entity(records->'debts',debt_id,item||jsonb_build_object('remaining',target)));
      if item->>'direction'='lent' then debit := account_id; credit := 'debt:'||debt_id; event_type := 'collect';
      else debit := 'debt:'||debt_id; credit := account_id; event_type := 'repay'; end if;
      entry := entry || jsonb_build_object('debtId',debt_id);
    when 'review' then
      if exists(select 1 from jsonb_array_elements(records->'reviews') where value->>'date'=effective::text) then raise exception 'This day already has a completed review.'; end if;
      select value into active_cycle from jsonb_array_elements(records->'cycles') where effective between (value->>'startDate')::date and (value->>'endDate')::date;
      limit_today := coalesce((active_cycle->>'dailyBudget')::bigint, (records->'profile'->>'dailyBudget')::bigint);
      if active_cycle is not null then
        start_date := (active_cycle->>'startDate')::date;
        select coalesce(sum(greatest(0,total)),0)::bigint into spent_before from (
          select sum(case when value->>'kind'='expense' then (value->>'amount')::bigint else -(value->>'amount')::bigint end) total
            from jsonb_array_elements(records->'transactions')
            where value->>'source'='daily' and value->>'kind' in ('expense','refund','reversal')
              and (value->>'date')::date >= start_date and (value->>'date')::date < effective
            group by value->>'date'
        ) prior_spend;
        select coalesce(sum((value->>'savings')::bigint+(value->>'flex')::bigint),0)::bigint into cycle_used from jsonb_array_elements(records->'reviews')
          where (value->>'date')::date >= start_date and (value->>'date')::date < effective;
        limit_today := least(limit_today,greatest(0,(active_cycle->>'limit')::bigint-cycle_used-spent_before));
      end if;
      select greatest(0,coalesce(sum(case when value->>'kind'='expense' then (value->>'amount')::bigint else -(value->>'amount')::bigint end),0))::bigint into spent
        from jsonb_array_elements(records->'transactions') where value->>'date'=effective::text and value->>'source'='daily' and value->>'kind' in ('expense','refund','reversal');
      funded := greatest(0,least(limit_today,spent+least(available_before,pocko_private.liquidity(owner,records,effective))));
      unused := greatest(0,funded-spent); shortfall := greatest(0,spent-funded);
      recovery := coalesce((p_command->>'recovery')::bigint,0);
      if recovery < 0 or recovery > least(shortfall,pocko_private.allocation_balance(owner,'flex')) then raise exception 'The recovery exceeds the shortfall or your Flex Wallet.'; end if;
      savings := unused*(records->'profile'->>'savingsPercent')::bigint/100;
      flex := unused-savings;
      perform pocko_private.add_allocation(owner,request_id,effective,'savings',savings,'review');
      perform pocko_private.add_allocation(owner,request_id,effective,'flex',flex,'review');
      perform pocko_private.add_allocation(owner,request_id,effective,'flex',-recovery,'recovery');
      records := jsonb_set(records,'{reviews}',jsonb_build_array(jsonb_build_object('date',effective,'spent',spent,'funded',funded,
        'savings',savings,'flex',flex,'shortfall',shortfall,'recovery',recovery)) || (records->'reviews'));
    when 'refund', 'reverse' then
      original_id := (p_command->>'referenceId')::uuid::text;
      select value into item from jsonb_array_elements(records->'transactions') where value->>'id'=original_id;
      if item is null or effective < (item->>'date')::date then raise exception 'Choose an existing entry and a valid date.'; end if;
      if exists(select 1 from jsonb_array_elements(records->'transactions') where value->>'kind'='reversal' and value->>'referenceId'=original_id)
      then raise exception 'This entry was already reversed.'; end if;
      select coalesce(sum((value->>'amount')::bigint),0)::bigint into refund_total from jsonb_array_elements(records->'transactions')
        where value->>'kind'='refund' and value->>'referenceId'=original_id;
      if kind='refund' then
        if item->>'kind'<>'expense' or amount>(item->>'amount')::bigint-refund_total then raise exception 'The refund exceeds the refundable expense balance.'; end if;
        event_type := 'refund';
      else
        if item->>'kind' not in ('expense','income','transfer','card-payment') or refund_total<>0 then raise exception 'This entry cannot be reversed in full.'; end if;
        amount := (item->>'amount')::bigint;
        event_type := 'reversal';
      end if;
      select p.credit,p.debit into debit,credit from pocko_private.postings p where p.owner_id=owner and p.id=original_id::uuid;
      if not found then raise exception 'Choose an existing ledger entry.'; end if;
      posting_amount := amount;
      spending_source := item->>'source';
      entry := jsonb_strip_nulls(entry||jsonb_build_object('accountId',item->>'accountId','toAccountId',item->>'toAccountId',
        'referenceId',original_id,'source',spending_source,'method',item->>'method','category',item->>'category'));
    when 'reconcile' then
      target := (p_command->>'actualBalance')::bigint;
      if target is null or abs(target)>100000000000 or (account->>'kind'='cash' and target<0) then raise exception 'Check the actual account balance.'; end if;
      existing_balance := pocko_private.account_balance(owner,account_id);
      amount := target - existing_balance;
      records := jsonb_set(records,'{reconciliations}',jsonb_build_array(entry||jsonb_build_object('actualBalance',target,
        'previousBalance',existing_balance)) || (records->'reconciliations'));
      if amount<>0 then
        debit := case when amount>0 then account_id else 'equity:adjustment' end;
        credit := case when amount>0 then 'equity:adjustment' else account_id end;
        posting_amount := abs(amount);
        event_type := 'adjustment';
      end if;
    when 'category-budget' then
      category := p_command->>'category'; target := (p_command->>'limit')::bigint;
      if category is null or category not in ('Food & drink','Transport','Shopping','Bills','Health','Entertainment','Other')
        or target is null or target not between 0 and 100000000000 then raise exception 'Check the category and limit.'; end if;
      records := jsonb_set(records,'{categoryBudgets}',coalesce((select jsonb_agg(value) from jsonb_array_elements(records->'categoryBudgets')
        where value->>'category'<>category),'[]'::jsonb)||jsonb_build_array(jsonb_build_object('category',category,'limit',target)));
    when 'cycle' then
      label := btrim(p_command->>'name'); target := (p_command->>'limit')::bigint; limit_today := (p_command->>'dailyBudget')::bigint;
      start_date := (p_command->>'startDate')::date; end_date := (p_command->>'endDate')::date;
      if label is null or length(label) not between 1 and 80 or target is null or target not between 1 and 100000000000
        or limit_today is null or limit_today not between 0 and 100000000000 or start_date is null or end_date is null or start_date>end_date
        or start_date<date '1900-01-01' or end_date>date '9999-12-31' then raise exception 'Check the cycle dates and limits.'; end if;
      if exists(select 1 from jsonb_array_elements(records->'cycles') where (value->>'startDate')::date <= end_date
        and (value->>'endDate')::date >= start_date) then raise exception 'Budget cycles cannot overlap.'; end if;
      records := jsonb_set(records,'{cycles}',jsonb_build_array(jsonb_build_object('id',request_id,'name',label,'startDate',start_date,'endDate',end_date,
        'dailyBudget',limit_today,'limit',target)) || (records->'cycles'));
    when 'goal' then
      label := btrim(p_command->>'name'); target := (p_command->>'target')::bigint;
      if label is null or length(label) not between 1 and 80 or target is null or target not between 1 and 100000000000
      then raise exception 'Check the goal name and target.'; end if;
      records := jsonb_set(records,'{goals}',jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id',request_id,'name',label,
        'target',target,'saved',0,'dueDate',due))) || (records->'goals'));
    when 'contribute' then
      funding_source := p_command->>'from'; goal_id := (p_command->>'goalId')::uuid::text;
      select value into item from jsonb_array_elements(records->'goals') where value->>'id'=goal_id;
      if item is null or funding_source is null or funding_source not in ('savings','flex','unallocated') then raise exception 'Choose an existing goal and funding source.'; end if;
      target := (item->>'saved')::bigint + amount;
      if target>(item->>'target')::bigint then raise exception 'That amount exceeds the rest of the goal.'; end if;
      existing_balance := case when funding_source='unallocated' then available_before else pocko_private.allocation_balance(owner,funding_source) end;
      if amount>existing_balance then raise exception 'There is not enough in that funding source.'; end if;
      if funding_source<>'unallocated' then perform pocko_private.add_allocation(owner,request_id,effective,funding_source,-amount,'contribution'); end if;
      perform pocko_private.add_allocation(owner,request_id,effective,'goal',amount,'contribution',goal_id::uuid);
      records := jsonb_set(records,'{goals}',pocko_private.replace_entity(records->'goals',goal_id,item||jsonb_build_object('saved',target)));
    when 'release' then
      funding_source := p_command->>'from';
      if funding_source is null or funding_source not in ('savings','flex') or amount>pocko_private.allocation_balance(owner,funding_source)
      then raise exception 'There is not enough in that funding source.'; end if;
      perform pocko_private.add_allocation(owner,request_id,effective,funding_source,-amount,'release');
    when 'reminder' then
      label := btrim(p_command->>'text'); debt_id := (p_command->>'debtId')::uuid::text;
      if label is null or length(label) not between 1 and 240 then raise exception 'Enter a reminder.'; end if;
      if debt_id is not null and not exists(select 1 from jsonb_array_elements(records->'debts') where value->>'id'=debt_id)
      then raise exception 'Choose an existing money owed record.'; end if;
      records := jsonb_set(records,'{reminders}',jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id',request_id,
        'text',label,'date',effective,'debtId',debt_id,'completed',false))) || (records->'reminders'));
    when 'complete-reminder' then
      original_id := (p_command->>'reminderId')::uuid::text;
      select value into item from jsonb_array_elements(records->'reminders') where value->>'id'=original_id;
      if item is null then raise exception 'Choose an existing reminder.'; end if;
      records := jsonb_set(records,'{reminders}',pocko_private.replace_entity(records->'reminders',original_id,item||jsonb_build_object('completed',true)));
    else raise exception 'This command is not supported.';
  end case;

  if debit is not null then
    insert into pocko_private.postings values(owner,request_id,effective,debit,credit,posting_amount);
    for item in select value from jsonb_array_elements(records->'accounts') where value->>'id' in (debit,credit) loop
      existing_balance := pocko_private.account_balance(owner,item->>'id');
      if abs(existing_balance)>100000000000 then raise exception 'The resulting account balance is too large.'; end if;
      if kind not in ('account','reconcile') and item->>'id'=credit and item->>'kind'<>'credit' and existing_balance<0
      then raise exception 'There is not enough money in %.',item->>'name'; end if;
    end loop;
    if kind in ('refund','reverse') and spending_source='flex' then
      restored := greatest(0,least(amount,pocko_private.liquidity(owner,records)-greatest(0,available_before)));
      perform pocko_private.add_allocation(owner,request_id,effective,'flex',restored,event_type);
    end if;
    if kind in ('expense','debt','settle','refund','reverse') then
      reserve := pocko_private.allocation_balance(owner);
      available_after := pocko_private.liquidity(owner,records);
      if reserve > 0 and available_after < least(available_before,0) then raise exception 'That would use money already allocated to savings, Flex or goals.'; end if;
    end if;
  end if;
  if event_type is not null then
    records := jsonb_set(records,'{transactions}',jsonb_build_array(entry||jsonb_build_object('kind',event_type,'amount',amount)) || (records->'transactions'));
  end if;
  update pocko_private.workspaces set state=records where owner_id=owner;
  return pocko_private.snapshot_impl();
end;
$$;

create function public.pocko_command(p_command jsonb) returns jsonb
language sql set search_path = '' as $$ select pocko_private.command_impl(p_command) $$;

create function pocko_private.push_due(owner uuid, effective date, daily_review boolean) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select (state->'profile'->>'reminders')::boolean and (
    exists(select 1 from jsonb_array_elements(state->'reminders') where not (value->>'completed')::boolean and (value->>'date')::date <= effective)
    or (daily_review and not exists(select 1 from jsonb_array_elements(state->'reviews') where (value->>'date')::date=effective))
  ) from pocko_private.workspaces where owner_id=owner), false)
$$;

revoke all on all functions in schema pocko_private from public, anon, authenticated;
revoke all on function public.pocko_snapshot(), public.pocko_command(jsonb) from public, anon, authenticated;
grant execute on function public.pocko_snapshot(), public.pocko_command(jsonb), pocko_private.snapshot_impl(), pocko_private.command_impl(jsonb) to authenticated;
