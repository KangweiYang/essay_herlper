# syntax=docker/dockerfile:1
FROM node:20-alpine

# Set working directory
WORKDIR /app

# Install dependencies for sharp (native module) + Chinese Fonts
RUN apk add --no-cache \
    python3 \
    make \
    g++ \
    vips-dev \
    font-noto-cjk \
    font-noto-extra \
    ttf-dejavu && \
    fc-cache -f

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy source code
COPY src ./src
COPY frontend ./frontend

# Create uploads and backups directories with proper permissions
RUN mkdir -p uploads backups && chmod 777 uploads backups

# Expose port
EXPOSE 3000

# Set environment variables
ENV NODE_ENV=production

# Start the application
CMD ["node", "src/server.js"]
