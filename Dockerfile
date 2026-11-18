FROM node:20-alpine

WORKDIR /app

RUN apk add --no-cache \
    curl \
    libreoffice \
    font-dejavu \
    ttf-freefont \
    ttf-liberation \
    tzdata

COPY package*.json ./

RUN npm i && npm i -g nodemon

COPY . .

ENV PORT=8000
ENV TZ=Asia/Kolkata

EXPOSE 8000

# Health check to verify application status
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD curl -f http://127.0.0.1:${PORT:-8000}/health || wget --spider -q http://127.0.0.1:${PORT:-8000}/health || exit 1

CMD ["npm", "start"]

