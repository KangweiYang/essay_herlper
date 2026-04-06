#!/bin/bash

cd "$(dirname "$0")"

if [ -f "app.pid" ]; then
    PID=$(cat app.pid)
    if kill -0 $PID 2>/dev/null; then
        kill $PID
        rm -f app.pid
        echo "Stopped (PID: $PID)"
    else
        rm -f app.pid
        echo "Process not found. Removed stale app.pid."
    fi
else
    echo "No running instance found."
fi
