#!/usr/bin/env bash
cd "$(dirname "$0")/.."
PSQL="kubectl -n prod exec postgres-0 -- psql -U postgres -d jobsearch"
scripts/apply-tuning.sh before
$PSQL -c "SELECT indexname FROM pg_indexes WHERE tablename IN ('vacancies','resumes') ORDER BY 1;" -c "DELETE FROM users WHERE email LIKE '%@loadtest.local';" -c "VACUUM FULL ANALYZE;"
scripts/campaign.sh beforeidx stress
scripts/apply-tuning.sh after
scripts/pack-results.sh lab8-beforeidx-results
echo "ALL DONE $(date +%T)"
