from flask import Flask, render_template, jsonify
import serial
import threading
import json
import time
from collections import deque
from flask import request

app = Flask(__name__)

# Change COM3 to the port shown in Arduino IDE > Tools > Port.
SERIAL_PORT = "COM3"
BAUD_RATE = 9600

latest_data = {
    "raw": None,
    "moisture": None,
    "soil_status": "WAITING",
    "pump": "OFF",
    "safety_lockout": False,
    "connected": False,
    "error": "Waiting for Arduino data..."
}
data_lock = threading.Lock()
sensor_history = deque(maxlen=6000)
history_sequence = 0


def read_arduino():
    global history_sequence

    # Keep retrying if Arduino is disconnected or the COM port is busy.
    while True:
        try:
            print(f"Connecting to Arduino on {SERIAL_PORT}...")
            with serial.Serial(SERIAL_PORT, BAUD_RATE, timeout=1) as ser:
                time.sleep(2)  # Arduino may reset when serial opens.
                with data_lock:
                    latest_data["connected"] = True
                    latest_data["error"] = ""
                print("Arduino connected.")

                while True:
                    line = ser.readline().decode("utf-8", errors="ignore").strip()
                    if not line:
                        continue
                    try:
                        incoming = json.loads(line)
                    except json.JSONDecodeError:
                        continue

                    if "raw" not in incoming:
                        continue

                    with data_lock:
                        latest_data.update(incoming)
                        latest_data["connected"] = True
                        latest_data["error"] = ""
                        raw = incoming["raw"]
                        valid_raw = (
                            isinstance(raw, int) and not isinstance(raw, bool)
                        ) or (
                            isinstance(raw, float) and raw.is_integer()
                        )
                        if valid_raw:
                            if 0 <= raw <= 1023:
                                history_sequence += 1
                                if raw < 500:
                                    soil_status = "WET"
                                elif raw <= 1020:
                                    soil_status = "DRY"
                                else:
                                    soil_status = "AIR"
                                sensor_history.append({
                                    "id": history_sequence,
                                    "timestamp": int(time.time() * 1000),
                                    "raw": int(raw),
                                    "soil_status": soil_status
                                })
                    print("Arduino:", incoming)

        except (serial.SerialException, OSError) as exc:
            with data_lock:
                latest_data["connected"] = False
                latest_data["error"] = str(exc)
            print("Arduino connection problem:", exc)
            time.sleep(3)


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/data")
def api_data():
    try:
        minutes = int(request.args.get("minutes", "1"))
    except ValueError:
        minutes = 1
    if minutes not in (1, 5, 30):
        minutes = 1

    try:
        after = max(0, int(request.args.get("after", "0")))
    except ValueError:
        after = 0

    with data_lock:
        cutoff = int(time.time() * 1000) - minutes * 60 * 1000
        response = latest_data.copy()
        response["history"] = [
            point.copy() for point in sensor_history
            if point["timestamp"] >= cutoff and point["id"] > after
        ]
        return jsonify(response)


if __name__ == "__main__":
    threading.Thread(target=read_arduino, daemon=True).start()
    app.run(host="127.0.0.1", port=5000, debug=False, use_reloader=False)
