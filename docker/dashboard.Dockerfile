FROM node:24-alpine

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY tsconfig.json ./
COPY tsconfig.build.json ./
COPY packages ./packages
COPY apps ./apps

RUN npm ci
RUN npm run build --workspace @hcs-mesh/admin-dashboard

CMD ["npm", "run", "start", "--workspace", "@hcs-mesh/admin-dashboard"]
