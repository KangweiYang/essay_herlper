#!/bin/bash

cd "$(dirname "$0")"
PORT_VALUE="${PORT:-3000}"

if [ -f "app.pid" ] && kill -0 $(cat app.pid) 2>/dev/null; then
    echo "App is already running (PID: $(cat app.pid))"
    echo "Use ./stop.sh to stop it first."
    exit 1
fi

if [ ! -d "node_modules" ]; then
    echo "Installing dependencies..."
    npm install
fi

echo "Starting Paper Assistant on port ${PORT_VALUE}..."
PORT="${PORT_VALUE}" nohup node src/server.js > app.log 2>&1 &
echo $! > app.pid

sleep 1

if kill -0 $(cat app.pid) 2>/dev/null; then
    echo "Started."
    echo "PID: $(cat app.pid)"
    echo "Port: ${PORT_VALUE}"
    echo "Logs: tail -f app.log"
else
    echo "Start failed. Check app.log"
    exit 1
fi
