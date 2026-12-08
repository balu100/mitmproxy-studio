FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt requirements-proxy.txt ./
RUN pip install --no-cache-dir -r requirements-proxy.txt && useradd --create-home --uid 10001 studio && mkdir -p /app/.studio-runtime /home/studio/.mitmproxy && chown -R studio:studio /app /home/studio
COPY --chown=studio:studio . /app
USER studio
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 STUDIO_RUNTIME=/app/.studio-runtime
EXPOSE 8765 8080
CMD ["python", "server.py", "--bind", "0.0.0.0"]
