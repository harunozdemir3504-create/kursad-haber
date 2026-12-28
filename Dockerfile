FROM node:22-slim

WORKDIR /app

# Bağımlılıkları kur
COPY package*.json ./
RUN npm ci --omit=dev

# Uygulama dosyalarını kopyala
COPY . .

# Hugging Face Spaces (non-root uid 1000) için SQLite ve uploads yazma izni
RUN mkdir -p /app/data /app/uploads && chmod -R 777 /app/data /app/uploads

# Hugging Face Spaces varsayılan portu 7860'tır
ENV NODE_ENV=production
ENV PORT=7860
EXPOSE 7860

CMD ["npm", "start"]
