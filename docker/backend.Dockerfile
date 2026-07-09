FROM node:24-alpine

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY tsconfig.json ./
COPY tsconfig.build.json ./
COPY packages ./packages
COPY apps ./apps
COPY scripts ./scripts

RUN npm ci
RUN node ./node_modules/typescript/bin/tsc -b tsconfig.build.json

CMD ["npm", "run", "start", "--workspace", "@hcs-mesh/platform-api"]
