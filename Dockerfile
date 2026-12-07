FROM apache/spark:3.5.1-python3

USER root
WORKDIR /work

# 1. Salin daftar library dan pasang secara permanen ke dalam image
COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt

# 2. Buat tautan (symlink) py4j dan daftarkan PYTHONPATH secara permanen
#    agar Python/Streamlit bisa langsung 'import pyspark' tanpa spark-submit
RUN ln -s /opt/spark/python/lib/py4j-*.zip /opt/spark/python/lib/py4j.zip
ENV PYTHONPATH="/opt/spark/python:/opt/spark/python/lib/py4j.zip"