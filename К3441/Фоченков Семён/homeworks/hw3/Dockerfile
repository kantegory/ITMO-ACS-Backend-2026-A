FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY demo.py .
USER 65534
CMD ["python","-m","uvicorn","demo:app","--host","127.0.0.1","--port","18429","--no-access-log"]
