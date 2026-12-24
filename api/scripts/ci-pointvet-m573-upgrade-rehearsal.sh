#!/usr/bin/env bash
# M.5.73 - synthetic legacy upgrade rehearsal on DISPOSABLE CI PostgreSQL 18 ONLY.
# Never read/download commercial data, run Railway, or use production URLs.
set -Eeuo pipefail
umask 077
die(){ printf 'POINTVET_M573_CI_BLOCKED: %s\n' "$*" >&2; exit 1; }
EXPECTED_URL="postgresql://pointvet_upgrade_ci:pointvet_upgrade_ci_only@localhost:5434/pointvet_upgrade_ci"
[[ "${GITHUB_ACTIONS:-}" == "true" ]] || die "GitHub Actions only"
[[ "${NODE_ENV:-}" == "test" ]] || die "NODE_ENV must equal test"
[[ "${DATABASE_URL:-}" == "$EXPECTED_URL" ]] || die "non-disposable database URL refused"
[[ "${POINTVET_M573_SYNTHETIC_ONLY:-}" == "YES" ]] || die "synthetic-only opt-in required"
[[ -n "${GITHUB_WORKSPACE:-}" && -n "${RUNNER_TEMP:-}" ]] || die "CI runner directories required"
command -v docker >/dev/null || die "Docker missing"
command -v npx >/dev/null || die "npx missing"
BASE="$GITHUB_WORKSPACE/main-baseline/api/prisma/migrations"
FULL="$GITHUB_WORKSPACE/api/prisma/migrations"
[[ -f "$BASE/migration_lock.toml" && -f "$FULL/migration_lock.toml" ]] ||
 die "missing isolated baseline/candidate migrations"
[[ "$(pwd)" == "$GITHUB_WORKSPACE/api" ]] || die "run only from CI api checkout"
count_dirs(){ find "$1" -mindepth 1 -maxdepth 1 -type d | wc -l | tr -d ' '; }
[[ "$(count_dirs "$BASE")" == "22" ]] || die "main baseline is not 22 migrations"
[[ "$(count_dirs "$FULL")" == "67" ]] || die "candidate is not 67 migrations"
SCRATCH="$(mktemp -d "$RUNNER_TEMP/m573-upgrade.XXXXXXXX")"
[[ -d "$SCRATCH" ]] || die "scratch unavailable"
cp -a "$FULL" "$SCRATCH/full"
restore_checkout(){
 if [[ -d "$SCRATCH/full" ]]; then
  rm -rf -- "$FULL"
  cp -a "$SCRATCH/full" "$FULL"
 fi
 rm -rf -- "$SCRATCH"
}
trap restore_checkout EXIT
psql_ci(){
 docker run --rm -i --network host \
  -e PGPASSWORD=pointvet_upgrade_ci_only public.ecr.aws/docker/library/postgres:18 \
  psql -X -q -A -t -v ON_ERROR_STOP=1 \
  -h 127.0.0.1 -p 5434 -U pointvet_upgrade_ci -d pointvet_upgrade_ci "$@"
}
actual="$(psql_ci -c "SELECT current_database() || ':' || current_user;" 2>/dev/null || true)"
# Identity verification without exposing names/connection info in logs.
[[ "$actual" == "pointvet_upgrade_ci:pointvet_upgrade_ci" ]] ||
 die "disposable database identity mismatch"
rm -rf -- "$FULL"
cp -a "$BASE" "$FULL"
npm run db:deploy
before="$(psql_ci -c "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")"
[[ "$before" == "22" ]] || die "baseline migration count mismatch"
# Insert only synthetic legacy rows. Prisma @updatedAt is required by PostgreSQL.
psql_ci <<'SQL'
BEGIN;
INSERT INTO public.organizacoes(id,slug,nome,"updatedAt")
 VALUES ('m573-org','m573-only-synthetic','M573 Synthetic',now());
INSERT INTO public.empresas(id,"organizacaoId",tipo,"razaoSocial","nomeFantasia",cnpj,"updatedAt")
 VALUES
 ('m573-co1','m573-org','LOJA_CONSULTORIO','Synthetic A','Synthetic A','98765000000001',now()),
 ('m573-co2','m573-org','BANHO_TOSA','Synthetic B','Synthetic B','98765000000002',now());
INSERT INTO public.clientes(id,"organizacaoId",nome,"updatedAt")
 VALUES ('m573-cli','m573-org','Synthetic Client',now());
INSERT INTO public.especies(id,"organizacaoId",nome,"updatedAt")
 VALUES ('m573-esp','m573-org','Synthetic Species',now());
INSERT INTO public.pets(id,"clienteId","especieId",nome,"updatedAt")
 VALUES ('m573-pet','m573-cli','m573-esp','Synthetic Pet',now());
INSERT INTO public.itens_catalogo(id,"empresaId",tipo,nome,"precoVenda","updatedAt")
 VALUES
 ('m573-cat1','m573-co1','PRODUTO','Synthetic A Item',10.00,now()),
 ('m573-cat2','m573-co2','PRODUTO','Synthetic B Item',20.00,now());
INSERT INTO public.comandas(id,"clienteId",status,"updatedAt")
 VALUES ('m573-mixed','m573-cli','ABERTA',now()),
        ('m573-single','m573-cli','ABERTA',now());
INSERT INTO public.comanda_itens(id,"comandaId","empresaId","itemCatalogoId",descricao,quantidade,"valorUnitario","valorTotal",status,"updatedAt")
 VALUES
 ('m573-line1','m573-mixed','m573-co1','m573-cat1','Synthetic A Item',1,10.00,10.00,'ATIVO',now()),
 ('m573-line2','m573-mixed','m573-co2','m573-cat2','Synthetic B Item',1,20.00,20.00,'ATIVO',now()),
 ('m573-line3','m573-single','m573-co1','m573-cat1','Synthetic A Item',1,10.00,10.00,'ATIVO',now());
INSERT INTO public.atendimentos_clinicos(id,"empresaId","clienteId","petId","comandaId","updatedAt")
 VALUES ('m573-clinical','m573-co1','m573-cli','m573-pet','m573-mixed',now());
INSERT INTO public.ordens_servico_banho_tosa(id,"empresaId","clienteId","petId","comandaId","updatedAt")
 VALUES ('m573-bath','m573-co2','m573-cli','m573-pet','m573-mixed',now());
COMMIT;
SQL
# Preserve only the fingerprints of synthetic links; no real data exists in CI.
read -r fingerprint_before < <(psql_ci -c "
 SELECT md5(string_agg(id || ':' || \"comandaId\" || ':' || \"empresaId\" || ':' || status::text, ',' ORDER BY id))
 FROM public.comanda_itens WHERE id LIKE 'm573-%';")
[[ -n "$fingerprint_before" ]] || die "synthetic item fingerprints missing"
[[ "$(psql_ci -c "SELECT count(*) FROM public.comandas WHERE id IN ('m573-mixed','m573-single');")" == "2" ]] ||
 die "synthetic comanda fixture failed"
[[ "$(psql_ci -c "SELECT count(DISTINCT \"empresaId\") FROM public.comanda_itens WHERE \"comandaId\"='m573-mixed';")" == "2" ]] ||
 die "synthetic two-company fixture failed"
rm -rf -- "$FULL"
cp -a "$SCRATCH/full" "$FULL"
# Rehearse the corrective migration against pre-existing internal and retail products.
SUPPLY_MIGRATION=20261220120000_internal_supply_cost_only
SUPPORT_MIGRATION=20261220160000_platform_support_attachments
NFCE_MIGRATION=20261220193000_nfce_native_foundation
NFCE_INTENT_MIGRATION=20261220223000_nfce_durable_intent
NFCE_ST_MIGRATION=20261220234500_nfce_icms_st
NFCE_RTC_MIGRATION=20261221010000_nfce_rtc_sn
NFCE_CONT_MIGRATION=20261221120000_nfce_contingencia
PASSWORD_RECOVERY_MIGRATION=20261223033000_password_recovery
CLINICAL_ISSUER_MIGRATION=20261224013000_clinical_issuer_identity
mv "$FULL/$SUPPLY_MIGRATION" "$FULL/$SUPPORT_MIGRATION" "$FULL/$NFCE_MIGRATION" "$FULL/$NFCE_INTENT_MIGRATION" "$FULL/$NFCE_ST_MIGRATION" "$FULL/$NFCE_RTC_MIGRATION" "$FULL/$NFCE_CONT_MIGRATION" "$FULL/$PASSWORD_RECOVERY_MIGRATION" "$FULL/$CLINICAL_ISSUER_MIGRATION" "$SCRATCH/"
npm run db:deploy
[[ "$(psql_ci -c "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")" == "58" ]] || die "pre-supply correction migration count mismatch"
psql_ci <<'SQL'
BEGIN;
UPDATE public.itens_catalogo SET "custoReferencia"=4,"lucroBruto"=6,"markupPercentual"=150,"margemBrutaPercentual"=60 WHERE id='m573-cat1';
UPDATE public.itens_catalogo SET "custoReferencia"=8,"lucroBruto"=12,"markupPercentual"=150,"margemBrutaPercentual"=60 WHERE id='m573-cat2';
INSERT INTO public.produtos (id,"itemId","somenteInsumo","custoMedio","updatedAt") VALUES
 ('m573-internal','m573-cat1',true,4,now()),('m573-retail','m573-cat2',false,8,now());
INSERT INTO public.historico_precos_itens(id,"itemCatalogoId","custoReferencia","precoVenda","lucroBruto","markupPercentual","margemBrutaPercentual")
 VALUES ('m573-hist','m573-cat1',4,10,6,150,60);
COMMIT;
SQL
mv "$SCRATCH/$SUPPLY_MIGRATION" "$FULL/"
npm run db:deploy
[[ "$(psql_ci -c "
SELECT CASE WHEN
 (SELECT count(*) FROM public.itens_catalogo WHERE id='m573-cat1' AND \"precoVenda\"=0 AND \"custoReferencia\"=4 AND \"lucroBruto\" IS NULL AND \"markupPercentual\" IS NULL AND \"margemBrutaPercentual\" IS NULL)=1
 AND (SELECT count(*) FROM public.itens_catalogo WHERE id='m573-cat2' AND \"precoVenda\"=20 AND \"custoReferencia\"=8 AND \"lucroBruto\"=12)=1
 AND (SELECT count(*) FROM public.historico_precos_itens WHERE id='m573-hist' AND \"precoVenda\"=10 AND \"lucroBruto\"=6)=1
 AND (SELECT count(*) FROM public.produtos WHERE id='m573-internal' AND \"custoMedio\"=4)=1
 AND (SELECT count(*) FROM public.comanda_itens WHERE id IN ('m573-line1','m573-line3') AND \"valorUnitario\"=10 AND \"valorTotal\"=10)=2
 THEN 'CONSISTENT' ELSE 'BLOCKED' END;")" == "CONSISTENT" ]] || die "internal price correction changed historical or retail data"
[[ "$(psql_ci -c "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")" == "59" ]] || die "pre-support migration count mismatch"
# A previously opened ticket and its original response must survive the new
# table with no retroactive attachments and no change to existing text/status.
psql_ci <<'SQL'
BEGIN;
INSERT INTO public.usuarios(id,nome,email,"senhaHash","updatedAt")
 VALUES ('m573-support-user','Synthetic Support','m573-support@ci.invalid','synthetic',now());
INSERT INTO public.platform_support_tickets(id,organization_id,subject,category,status,opened_by)
 VALUES ('10000000-0000-4000-8000-000000000001','m573-org','Legacy support subject','GERAL','AGUARDANDO_CLIENTE','m573-support-user');
INSERT INTO public.platform_support_messages(id,ticket_id,author_id,body,is_staff)
 VALUES ('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','m573-support-user','Legacy support message',true);
COMMIT;
SQL
mv "$SCRATCH/$SUPPORT_MIGRATION" "$FULL/"
npm run db:deploy
[[ "$(psql_ci -c "
SELECT CASE WHEN
 (SELECT count(*) FROM public.platform_support_tickets WHERE id='10000000-0000-4000-8000-000000000001'::uuid AND subject='Legacy support subject' AND status='AGUARDANDO_CLIENTE')=1
 AND (SELECT count(*) FROM public.platform_support_messages WHERE id='10000000-0000-4000-8000-000000000002'::uuid AND body='Legacy support message' AND is_staff AND NOT has_attachments)=1
 AND (SELECT count(*) FROM public.platform_support_attachments)=0
 THEN 'CONSISTENT' ELSE 'BLOCKED' END;")" == "CONSISTENT" ]] || die "support migration altered legacy messages"
[[ "$(psql_ci -c "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")" == "60" ]] || die "pre-NFC-e migration count mismatch"
# Existing configuration and simulated document from the previous release:
# new fields only, no new series/credentials/counters and no fiscal conversion.
psql_ci <<'SQL'
BEGIN;
INSERT INTO public.configuracoes_fiscais_empresas (id,"empresaId",regime,ambiente,"serieNfce","provedorFiscal","emissaoAutomaticaVenda","updatedAt")
 VALUES ('m573-fiscal-1','m573-co1','MEI','HOMOLOGACAO','7','development',true,now()),
        ('m573-fiscal-2','m573-co2','SIMPLES_NACIONAL','HOMOLOGACAO','8','development',false,now());
INSERT INTO public.documentos_fiscais (id,"empresaId",tipo,status,ambiente,simulado,numero,serie,protocolo,"valorTotal","updatedAt")
 VALUES ('m573-doc','m573-co1','NFCE','AUTORIZADO','HOMOLOGACAO',true,'HOM-77','7','SIM-77',10,now());
COMMIT;
SQL
mv "$SCRATCH/$NFCE_MIGRATION" "$FULL/"
npm run db:deploy
[[ "$(psql_ci -c "
SELECT CASE WHEN
 (SELECT count(*) FROM public.configuracoes_fiscais_empresas WHERE id='m573-fiscal-1' AND crt=4 AND NOT \"nfceHabilitada\" AND \"nfceMeiSobDemanda\" AND \"serieNfce\"='7' AND \"emissaoAutomaticaVenda\")=1
 AND (SELECT count(*) FROM public.configuracoes_fiscais_empresas WHERE id='m573-fiscal-2' AND crt=1 AND NOT \"nfceHabilitada\" AND \"serieNfce\"='8')=1
 AND (SELECT count(*) FROM public.documentos_fiscais WHERE id='m573-doc' AND simulado AND status='AUTORIZADO' AND numero='HOM-77' AND protocolo='SIM-77' AND \"nfceNumero\" IS NULL)=1
 AND (SELECT count(*) FROM public.series_nfce_caixas)=0
 AND (SELECT count(*) FROM public.credenciais_nfce)=0
 THEN 'CONSISTENT' ELSE 'BLOCKED' END;")" == "CONSISTENT" ]] || die "NFC-e migration activated or changed legacy fiscal records"
# A finalized legacy sale must not acquire an automatic intent during upgrade.
[[ "$(psql_ci -c "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")" == "61" ]] || die "pre-intent migration count mismatch"
psql_ci <<'SQL'
INSERT INTO public.vendas(id,"empresaId","usuarioId",status,subtotal,"valorTotal","finalizadaEm","updatedAt")
 VALUES ('m573-old-sale','m573-co1','m573-support-user','FINALIZADA',10,10,now(),now());
SQL
mv "$SCRATCH/$NFCE_INTENT_MIGRATION" "$FULL/"
npm run db:deploy
[[ "$(psql_ci -c "
SELECT CASE WHEN
 (SELECT count(*) FROM public.vendas WHERE id='m573-old-sale' AND status='FINALIZADA' AND NOT \"nfceAutoPendente\" AND \"nfceAutoAtivacao\" IS NULL)=1
 AND (SELECT count(*) FROM public.configuracoes_fiscais_empresas WHERE \"nfceAutoAtivacao\" IS NOT NULL)=0
 AND (SELECT count(*) FROM public.documentos_fiscais WHERE id='m573-doc' AND simulado AND status='AUTORIZADO')=1
 THEN 'CONSISTENT' ELSE 'BLOCKED' END;")" == "CONSISTENT" ]] || die "durable intent changed legacy fiscal behavior"
[[ "$(psql_ci -c "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")" == "62" ]] || die "pre-ST migration count mismatch"
psql_ci <<'SQL'
INSERT INTO public.configuracoes_fiscais_itens(id,"itemCatalogoId",ncm,cfop,"origemMercadoria","cstCsosn","updatedAt")
 VALUES ('m573-st-legacy','m573-cat2','23091000','5405','0','500',now());
SQL
mv "$SCRATCH/$NFCE_ST_MIGRATION" "$FULL/"
npm run db:deploy
[[ "$(psql_ci -c "SELECT count(*) FROM public.configuracoes_fiscais_itens WHERE id='m573-st-legacy' AND cfop='5405' AND \"cstCsosn\"='500' AND \"nfceIcmsSt\" IS NULL;")" == "1" ]] || die "ST migration changed legacy tax classification"
[[ "$(psql_ci -c "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")" == "63" ]] || die "pre-RTC migration count mismatch"
mv "$SCRATCH/$NFCE_RTC_MIGRATION" "$FULL/"
npm run db:deploy
[[ "$(psql_ci -c "SELECT count(*) FROM public.configuracoes_fiscais_empresas WHERE id IN ('m573-fiscal-1','m573-fiscal-2') AND \"nfceRtcConfig\" IS NULL;")" == "2" ]] || die "RTC migration filled legacy company tax profile"
[[ "$(psql_ci -c "SELECT count(*) FROM public.configuracoes_fiscais_itens WHERE id='m573-st-legacy' AND cfop='5405' AND \"cstCsosn\"='500' AND \"nfceIcmsSt\" IS NULL AND \"nfceRtcItem\" IS NULL;")" == "1" ]] || die "RTC migration changed legacy item tax profile"
mv "$SCRATCH/$NFCE_CONT_MIGRATION" "$FULL/"
npm run db:deploy
[[ "$(psql_ci -c 'SELECT count(*) FROM public.documentos_fiscais WHERE "nfceContingenciaMotivo" IS NOT NULL OR "nfceContingenciaPreparadaEm" IS NOT NULL;')" == "0" ]] || die "contingency migration filled legacy rows"
[[ "$(psql_ci -c "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")" == "65" ]] || die "pre-recovery migration count mismatch"
mv "$SCRATCH/$PASSWORD_RECOVERY_MIGRATION" "$FULL/"
npm run db:deploy
[[ "$(psql_ci -c "SELECT count(*) FROM public.recuperacoes_senha;")" == "0" ]] || die "recovery migration created unexpected credentials"
[[ "$(psql_ci -c "SELECT count(*) FROM public.usuarios WHERE id='m573-support-user' AND \"senhaHash\"='synthetic' AND email='m573-support@ci.invalid';")" == "1" ]] || die "recovery migration changed existing credentials"
[[ "$(psql_ci -c "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")" == "66" ]] || die "pre-clinical issuer migration count mismatch"
mv "$SCRATCH/$CLINICAL_ISSUER_MIGRATION" "$FULL/"
npm run db:deploy
[[ "$(psql_ci -c 'SELECT count(*) FROM public.empresas WHERE "registroCrmv" IS NOT NULL OR "enderecoClinico" IS NOT NULL OR "telefoneClinico" IS NOT NULL;')" == "0" ]] || die "clinical migration filled legacy company identity"
[[ "$(psql_ci -c 'SELECT count(*) FROM public.usuario_empresas WHERE crmv IS NOT NULL;')" == "0" ]] || die "clinical migration assigned professional registration"
after="$(psql_ci -c "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")"
[[ "$after" == "67" ]] || die "45 candidate migrations did not complete"
failures="$(psql_ci -c "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL;")"
[[ "$failures" == "0" ]] || die "unfinished migrations"
read -r fingerprint_after < <(psql_ci -c "
 SELECT md5(string_agg(id || ':' || \"comandaId\" || ':' || \"empresaId\" || ':' || status::text, ',' ORDER BY id))
 FROM public.comanda_itens WHERE id LIKE 'm573-%';")
[[ "$fingerprint_before" == "$fingerprint_after" ]] || die "item CNPJ links/status changed"
result="$(psql_ci -c "
SELECT CASE WHEN
 (SELECT count(*) FROM public.comandas WHERE id IN ('m573-mixed','m573-single') AND \"organizacaoId\"='m573-org')=2
 AND (SELECT count(*) FROM public.comandas WHERE \"clienteId\"='m573-cli')=2
 AND (SELECT count(*) FROM public.comanda_itens WHERE \"comandaId\" IN ('m573-mixed','m573-single'))=3
 AND (SELECT count(*) FROM public.atendimentos_clinicos WHERE id='m573-clinical' AND \"empresaId\"='m573-co1' AND \"comandaId\"='m573-mixed')=1
 AND (SELECT count(*) FROM public.ordens_servico_banho_tosa WHERE id='m573-bath' AND \"empresaId\"='m573-co2' AND \"comandaId\"='m573-mixed')=1
 AND (SELECT count(*) FROM public.vendas WHERE \"comandaId\" IN ('m573-mixed','m573-single'))=0
 AND (SELECT count(*) FROM public.comandas WHERE id='m573-mixed' AND status='ABERTA' AND \"empresaOrigemId\" IN ('m573-co1','m573-co2'))=1
 AND (SELECT count(*) FROM public.comandas WHERE id='m573-single' AND \"empresaOrigemId\"='m573-co1')=1
 AND (SELECT count(DISTINCT \"empresaId\") FROM public.comanda_itens WHERE \"comandaId\"='m573-mixed')=2
 THEN 'CONSISTENT' ELSE 'BLOCKED' END;")"
[[ "$result" == "CONSISTENT" ]] || die "legacy multi-CNPJ invariant mismatch"
printf 'POINTVET_M573_SYNTHETIC_UPGRADE_CONSISTENT baselineMigrations=%s candidateMigrations=%s appliedNew=%s legacyComandas=2 mixedComandas=1 retainedItems=3 clinical=1 bath=1 sales=0 productionAuthorized=false\n' "$before" "$after" "$((after-before))"




