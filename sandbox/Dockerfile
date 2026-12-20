# DoubleCheck sandbox image: Java 21 + Node.js 20.
# Code under test runs in containers started from this image with
#   --network none --read-only --cap-drop ALL --user 65534 --pids-limit 256 --memory ...
# Build once:  npm run sandbox:build   (or: docker build -t doublecheck-sandbox sandbox)
FROM node:20-bookworm-slim AS node

FROM eclipse-temurin:21-jdk-jammy
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY JavaHarness.java /opt/dc-classes/src/JavaHarness.java
# Pre-compile the Java harness; run-job.js uses it when the sha256 matches the mounted source.
RUN javac -encoding UTF-8 -d /opt/dc-classes /opt/dc-classes/src/JavaHarness.java \
 && node -e "const c=require('crypto'),f=require('fs');f.writeFileSync('/opt/dc-classes/harness.sha',c.createHash('sha256').update(f.readFileSync('/opt/dc-classes/src/JavaHarness.java','utf8')).digest('hex'))" \
 && node --version && java -version
USER 65534:65534
WORKDIR /tmp
