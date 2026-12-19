FROM python:3.12-slim
RUN pip install --no-cache-dir --only-binary=:all: pypdf==7.4.1 python-docx==1.2.0
COPY parse.py /parse.py
USER 65534:65534
ENTRYPOINT ["python","-B","/parse.py"]
