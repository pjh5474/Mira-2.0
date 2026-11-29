# Build from the repository root on Linux x86-64.
FROM debian:trixie-slim@sha256:ab3b3c8c5159eebfca4376430132d53c4d425f869c765ecbe47177a030da575d AS system
COPY src/runtime/reader-system.txt /opt/mira-reader/reader-system.txt
RUN apt-get update \
    && apt-get install -y --no-install-recommends $(cat /opt/mira-reader/reader-system.txt) \
    && rm -rf /var/lib/apt/lists/*

FROM system AS dependencies
COPY src/runtime/reader-requirements.txt /opt/mira-reader/reader-requirements.txt
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates python3.13-venv=3.13.5-2+deb13u5 \
    && /usr/bin/python3.13 -m venv /opt/mira-reader/venv \
    && /opt/mira-reader/venv/bin/pip install --no-cache-dir --require-hashes --only-binary=:all: \
        -r /opt/mira-reader/reader-requirements.txt \
    && /opt/mira-reader/venv/bin/pip check \
    && /opt/mira-reader/venv/bin/pip uninstall -y pip

FROM system
COPY --from=dependencies /opt/mira-reader/venv /opt/mira-reader/venv
COPY src/runtime/reader-requirements.txt src/runtime/reader-launch.py src/runtime/read-original.py /opt/mira-reader/
RUN install -d -m 0755 -o root -g root /opt/mira-reader/inputs \
    && /usr/bin/pdfinfo -v \
    && /usr/bin/pdftotext -v \
    && /usr/bin/setpriv --reuid=10001 --regid=10001 --clear-groups --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs \
        /opt/mira-reader/venv/bin/python -I -X utf8 /opt/mira-reader/reader-launch.py --probe
