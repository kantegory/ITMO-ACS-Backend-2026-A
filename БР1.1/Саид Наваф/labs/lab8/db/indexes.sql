CREATE INDEX IF NOT EXISTS idx_vacancies_active_created ON vacancies (created_at DESC) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_resumes_active_created ON resumes (created_at DESC) WHERE is_active = TRUE;
