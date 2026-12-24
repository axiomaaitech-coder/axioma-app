-- PLANO CORPORATIVO (grandes empresas) — proposta com preço, pessoas e IA combinados caso a caso, paga pela Stripe.
-- Rodar os blocos em ordem, no Supabase, ANTES de publicar o código. Pode rodar de novo sem estragar nada.
-- Os planos MEI, Essencial, Empresa e Premium não mudam.

-- ===== BLOCO 1: tabelas e coluna =====
-- contrato = limites combinados: {"pessoas":n,"openai":n,"anthropic":n,"nota":n,"relatorios":n}. Só vale com plano 'corporate'.
alter table public.empresas add column if not exists contrato jsonb;

-- Quem da equipe Axioma pode criar proposta (só se altera aqui, pelo banco).
create table if not exists public.axioma_admins (user_id uuid primary key references auth.users(id) on delete cascade);

create table if not exists public.propostas_corporativas (
  id uuid primary key default gen_random_uuid(),
  cliente_nome text not null,
  cliente_email text not null,
  valor_centavos int not null check (valor_centavos >= 100),
  periodo text not null check (periodo in ('mensal','anual')),
  pessoas int not null check (pessoas > 0),
  ia_openai int not null check (ia_openai >= 0),
  ia_anthropic int not null check (ia_anthropic >= 0),
  ia_nota int not null check (ia_nota >= 0),
  relatorios int not null check (relatorios >= 0),
  situacao text not null default 'aberta' check (situacao in ('aberta','paga','cancelada')),
  expira_em timestamptz not null default now() + interval '30 days',
  stripe_session_id text,
  stripe_subscription_id text,
  criado_por uuid,
  pago_por uuid,
  paga_em timestamptz,
  criado_em timestamptz not null default now()
);
-- Sem policy de propósito: o navegador não lê nem grava; só o servidor (chave de serviço).
alter table public.axioma_admins enable row level security;
alter table public.propostas_corporativas enable row level security;
revoke all on public.axioma_admins, public.propostas_corporativas from anon, authenticated;
grant all on public.axioma_admins, public.propostas_corporativas to service_role;

-- ===== BLOCO 2: limite de pessoas do contrato =====
create or replace function public.equipe_vagas(p_empresa uuid)
returns table (plano text, limite integer, ocupadas integer)
language sql
stable
security definer
set search_path = public
as $$
  select e.plano,
    case when e.plano = 'corporate' then coalesce((e.contrato->>'pessoas')::int, 10) else public.plano_limite_pessoas(e.plano) end,
    (1
     + (select count(*) from empresa_usuarios eu
        left join empresa_equipe q on q.id = eu.convite_id
        where eu.empresa_id = p_empresa and eu.papel not in ('dono', 'operador')
          and eu.suspenso_em is null and (eu.acesso_expira_em is null or eu.acesso_expira_em > now())
          and coalesce(q.relacao, '') not in ('contador', 'consultor')
          and (q.acesso_dias is null or q.acesso_dias > 7))
     + (select count(*) from empresa_equipe q
        where q.empresa_id = p_empresa and q.convite_aceito = false
          and q.situacao in ('enviado', 'aguardando_aprovacao')
          and (q.expira_em is null or q.expira_em > now())
          and coalesce(q.papel, '') <> 'operador'
          and coalesce(q.relacao, '') not in ('contador', 'consultor')
          and (q.acesso_dias is null or q.acesso_dias > 7))
    )::integer
  from empresas e
  where e.id = p_empresa
    and ((select auth.uid()) is null or p_empresa in (select public.empresas_do_usuario()))
$$;

-- ===== BLOCO 3: IA e relatórios do contrato =====
create or replace function public.ia_situacao(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e record; v_plano text; v_desde timestamptz; v_inicio timestamptz; v_fim timestamptz;
  v_teste boolean; v_teste_ia_ate timestamptz; v_meses int; v_tipo text; v_res jsonb := '{}'::jsonb;
  v_lim int; v_usado int; v_rec int;
begin
  if p_empresa not in (select public.empresas_do_usuario()) then raise exception 'sem acesso a esta empresa'; end if;
  select * into e from empresas where id = p_empresa;
  if e.plano_ativo then v_plano := e.plano; v_desde := e.plano_desde;
  else select p.plano, p.created_at into v_plano, v_desde from perfis p where p.user_id = e.user_id and p.plano_ativo; end if;
  v_desde := coalesce(v_desde, e.created_at, now());
  v_teste := e.teste_ate is not null and now() < e.teste_ate;
  if v_teste then
    v_inicio := v_desde; v_fim := e.teste_ate; v_teste_ia_ate := v_desde + interval '3 days';
  else
    v_desde := coalesce(e.teste_ate, v_desde); -- o mês do saldo vira no dia da cobrança (fim do teste)
    v_meses := (extract(year from age(now(), v_desde)) * 12 + extract(month from age(now(), v_desde)))::int;
    v_inicio := v_desde + make_interval(months => v_meses);
    v_fim := v_desde + make_interval(months => v_meses + 1);
  end if;
  foreach v_tipo in array array['openai','anthropic','nota'] loop
    v_lim := case when v_teste and now() >= v_teste_ia_ate then 0
                  when v_teste then ia_limite_plano('teste', v_tipo)
                  when v_plano = 'corporate' then coalesce((e.contrato->>v_tipo)::int, 0)
                  else ia_limite_plano(v_plano, v_tipo) end;
    select count(*) into v_usado from ia_consumo where empresa_id = p_empresa and tipo = v_tipo and fonte = case when v_teste then 'teste' else 'plano' end and criado_em >= v_inicio;
    v_rec := case v_tipo when 'openai' then e.ia_recarga_openai when 'anthropic' then e.ia_recarga_anthropic else e.ia_recarga_nota end;
    v_res := v_res || jsonb_build_object(v_tipo, jsonb_build_object('limite', v_lim, 'usado', v_usado, 'recarga', v_rec, 'restante', greatest(v_lim - v_usado, 0) + v_rec));
  end loop;
  return v_res || jsonb_build_object('plano', v_plano, 'teste', v_teste, 'teste_ia_ate', v_teste_ia_ate, 'teste_ate', e.teste_ate,
    'ciclo_inicio', v_inicio, 'ciclo_fim', v_fim, 'ilimitada', e.ia_ilimitada,
    'relatorios', case when v_plano = 'corporate' then (e.contrato->>'relatorios')::int end);
end $$;

-- ===== BLOCO 4: trava — o navegador também não mexe no contrato =====
create or replace function public.fn_empresas_campos_protegidos() returns trigger
language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'INSERT' then
    new.plano := null; new.plano_ativo := false; new.plano_desde := null; new.assinante_user_id := null; new.teste_ate := null;
    new.ia_recarga_openai := 0; new.ia_recarga_anthropic := 0; new.ia_recarga_nota := 0; new.ia_ilimitada := false;
    new.contrato := null;
  else
    new.plano := old.plano; new.plano_ativo := old.plano_ativo; new.plano_desde := old.plano_desde;
    new.assinante_user_id := old.assinante_user_id; new.teste_ate := old.teste_ate;
    new.ia_recarga_openai := old.ia_recarga_openai; new.ia_recarga_anthropic := old.ia_recarga_anthropic;
    new.ia_recarga_nota := old.ia_recarga_nota; new.ia_ilimitada := old.ia_ilimitada;
    new.contrato := old.contrato;
  end if;
  return new;
end $$;

-- ===== BLOCO 5: quem pode criar proposta =====
-- Troque o texto abaixo pelo e-mail com que você entra no Axioma. Deve responder "1" em administradores.
insert into public.axioma_admins (user_id)
select id from auth.users where lower(email) = lower('COLOQUE-AQUI-O-EMAIL-DE-LOGIN')
on conflict do nothing;
select count(*) as administradores from public.axioma_admins;

-- ===== BLOCO 6: conferência (deve vir vazio; se listar algo, a regra precisa aceitar 'corporate') =====
select conrelid::regclass as tabela, conname as regra, pg_get_constraintdef(oid) as definicao
from pg_constraint
where contype = 'c' and conrelid in ('public.perfis'::regclass, 'public.empresas'::regclass)
  and pg_get_constraintdef(oid) ilike '%enterprise%' and pg_get_constraintdef(oid) not ilike '%corporate%';
