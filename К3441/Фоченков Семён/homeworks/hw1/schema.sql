CREATE TABLE pipeline (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    pipeline_type text NOT NULL,
    status text NOT NULL CHECK (status IN ('starting','running','completed','failed','some_failed','stopped')),
    date_created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE job (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    status text NOT NULL,
    date_created timestamptz NOT NULL DEFAULT now(),
    date_updated timestamptz NOT NULL DEFAULT now(),
    CHECK (date_updated >= date_created)
);
CREATE TABLE pipeline_job (
    pipeline_id bigint REFERENCES pipeline(id) ON DELETE CASCADE,
    job_id bigint REFERENCES job(id) ON DELETE RESTRICT,
    stage_index integer NOT NULL CHECK (stage_index >= 0),
    dont_show boolean NOT NULL DEFAULT false,
    PRIMARY KEY (pipeline_id,job_id)
);
CREATE INDEX pipeline_latest ON pipeline(date_created DESC,id DESC);
CREATE INDEX stage_jobs ON pipeline_job(pipeline_id,stage_index);
CREATE INDEX job_runs ON pipeline_job(job_id);
