#!/usr/bin/env bash
cd "$(dirname "$0")/.."

PSQL="kubectl -n prod exec postgres-0 -- psql -U postgres -d jobsearch"

clean_db() {
  $PSQL -c "DELETE FROM users WHERE email LIKE '%@loadtest.local';" -c "VACUUM FULL ANALYZE;" -c "SELECT (SELECT count(*) FROM vacancies) AS vacancies, (SELECT count(*) FROM resumes) AS resumes, (SELECT count(*) FROM users) AS users;"
}

stage() {
  clean_db
  scripts/campaign.sh "$1" stress
}

echo "== after2 $(date +%T)"
scripts/apply-tuning.sh after
stage after2

echo "== before2 $(date +%T)"
scripts/apply-tuning.sh before
stage before2

echo "== after with index $(date +%T)"
scripts/apply-tuning.sh after
$PSQL -c "CREATE INDEX IF NOT EXISTS idx_vacancies_active_created ON vacancies (created_at DESC) WHERE is_active = TRUE;" -c "CREATE INDEX IF NOT EXISTS idx_resumes_active_created ON resumes (created_at DESC) WHERE is_active = TRUE;"
stage afteridx

scripts/pack-results.sh lab8-final-results
echo "ALL DONE $(date +%T)"
