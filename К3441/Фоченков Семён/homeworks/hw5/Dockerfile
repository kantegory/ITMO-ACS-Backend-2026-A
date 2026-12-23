FROM python:3.12-alpine
WORKDIR /app
RUN pip install --no-cache-dir pika==1.3.2
COPY queue_demo.py .
ENTRYPOINT ["python", "queue_demo.py"]
