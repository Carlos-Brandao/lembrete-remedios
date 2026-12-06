#!/usr/bin/env bash
# Roda os testes de banco num Postgres 16 LOCAL e descartável (nunca no Supabase de verdade).
# Uso: PGHOST=/caminho/do/socket PGPORT=5432 supabase/tests/rodar.sh
# Os ERROR na saída são esperados quando a linha testa uma recusa (veja o \echo antes de cada bloco).
set -euo pipefail
cd "$(dirname "$0")"
M=../migrations
novo() { dropdb --if-exists "$1"; createdb "$1"
  for f in 00-stub-supabase.sql $M/20261206000000_inicial.sql $M/20261207000000_fase2.sql; do psql -q -d "$1" -f "$f" >/dev/null; done; }
novo remedios_t1; psql -q -d remedios_t1 -f 10-cadastro.sql
novo remedios_t2; psql -q -d remedios_t2 -f 20-insistencia.sql
psql -q -d remedios_t2 -f 30-agente.sql   # reaproveita o banco do teste anterior
