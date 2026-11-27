const connection = document.getElementById("connection");
const connectionDot = document.getElementById("connectionDot");
const connectionError = document.getElementById("connectionError");
const chartMessage = document.getElementById("chartMessage");
const timeFilter = document.getElementById("timeFilter");
const languageSelect = document.getElementById("languageSelect");
const chartPoints = [];

let chart = null;
let chartUnavailable = false;
let lastSequence = 0;
let selectedMinutes = Number(timeFilter.value);
let currentLanguage = "en";
let currentTheme = "day";
let latestData = null;
let connectionKnown = false;

function t(key) {
    return translations[currentLanguage][key] || translations.en[key] || key;
}

function classifyReading(status) {
    if (status === "WET") return "wet";
    if (status === "DRY") return "dry";
    return "air";
}

function translateCondition(status) {
    if (status === "WET") return t("wet");
    if (status === "DRY") return t("dry");
    if (status === "AIR") return t("air");
    return t("waiting");
}

function themeColor(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function updateThemeButton() {
    const isNight = currentTheme === "night";
    document.querySelector("#themeToggle .theme-icon").textContent = isNight ? "☾" : "☀";
    document.querySelector("#themeToggle .theme-label").textContent = t(isNight ? "themeNight" : "themeDay");
    document.getElementById("themeToggle").setAttribute(
        "aria-label",
        t(isNight ? "switchToDay" : "switchToNight")
    );
}

function setTheme(theme, persist) {
    currentTheme = theme === "night" ? "night" : "day";
    document.documentElement.dataset.theme = currentTheme;
    updateThemeButton();
    if (persist) {
        try {
            localStorage.setItem("smartPlantTheme", currentTheme);
        } catch (error) {
            console.warn("Could not save the selected theme.", error);
        }
    }
    updateChartTheme();
    renderChart();
}

function updateChartTheme() {
    if (!chart) return;
    const textColor = themeColor("--text-muted");
    const gridColor = themeColor("--chart-grid");
    chart.options.scales.x.ticks.color = textColor;
    chart.options.scales.y.ticks.color = textColor;
    chart.options.scales.x.grid.color = gridColor;
    chart.options.scales.y.grid.color = gridColor;
    chart.options.plugins.legend.labels.color = textColor;
    chart.options.scales.x.title.color = textColor;
    chart.options.scales.y.title.color = textColor;
    chart.data.datasets[1].borderColor = themeColor("--wet-color");
    chart.data.datasets[2].borderColor = themeColor("--air-color");
    chart.update("none");
}

function updateChartLanguage() {
    if (!chart) return;
    chart.data.datasets[0].label = t("chartDataset");
    chart.data.datasets[1].label = t("wetThreshold");
    chart.data.datasets[2].label = t("dryThreshold");
    chart.options.scales.x.title.text = t("axisTime");
    chart.options.scales.y.title.text = t("axisValue");
    chart.update("none");
}

function createChart() {
    if (typeof Chart === "undefined") {
        chartUnavailable = true;
        chartMessage.textContent = t("chartLoadError");
        return;
    }

    chart = new Chart(document.getElementById("sensorChart"), {
        type: "line",
        data: {
            labels: [],
            datasets: [
                {
                    label: t("chartDataset"),
                    data: [],
                    borderWidth: 2,
                    pointRadius: 2,
                    pointHoverRadius: 5,
                    pointBackgroundColor: [],
                    tension: 0.2,
                    segment: {
                        borderColor: context => {
                            const point = chartPoints[context.p1DataIndex];
                            return point ? themeColor(`--${classifyReading(point.soil_status)}-color`) : themeColor("--accent");
                        }
                    }
                },
                {
                    label: t("wetThreshold"),
                    data: [],
                    borderColor: themeColor("--wet-color"),
                    borderDash: [6, 5],
                    borderWidth: 1.5,
                    pointRadius: 0
                },
                {
                    label: t("dryThreshold"),
                    data: [],
                    borderColor: themeColor("--air-color"),
                    borderDash: [6, 5],
                    borderWidth: 1.5,
                    pointRadius: 0
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            interaction: { intersect: false, mode: "index" },
            plugins: {
                legend: { labels: { color: themeColor("--text-muted"), usePointStyle: true } },
                tooltip: {
                    callbacks: {
                        label: context => {
                            const point = chartPoints[context.dataIndex];
                            if (context.datasetIndex === 1) {
                                return `${t("wetThreshold")}: ${context.parsed.y}`;
                            }
                            if (context.datasetIndex === 2) {
                                return `${t("dryThreshold")}: ${context.parsed.y}`;
                            }
                            const condition = point ? translateCondition(point.soil_status) : t("unknown");
                            return `${t("tooltipReading")}: ${context.parsed.y} / 1023 (${condition})`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    title: { display: true, text: t("axisTime"), color: themeColor("--text-muted") },
                    ticks: { color: themeColor("--text-muted"), maxTicksLimit: 8, maxRotation: 0 },
                    grid: { color: themeColor("--chart-grid") }
                },
                y: {
                    min: 0,
                    max: 1023,
                    title: { display: true, text: t("axisValue"), color: themeColor("--text-muted") },
                    ticks: { color: themeColor("--text-muted"), stepSize: 200 },
                    grid: { color: themeColor("--chart-grid") }
                }
            }
        }
    });
}

function renderChart() {
    if (!chart) {
        if (chartUnavailable) chartMessage.textContent = t("chartLoadError");
        return;
    }

    const cutoff = Date.now() - selectedMinutes * 60 * 1000;
    while (chartPoints.length && chartPoints[0].timestamp < cutoff) {
        chartPoints.shift();
    }

    const locale = translations[currentLanguage].locale;
    chart.data.labels = chartPoints.map(point =>
        new Date(point.timestamp).toLocaleTimeString(locale, {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit"
        })
    );
    chart.data.datasets[0].data = chartPoints.map(point => point.raw);
    chart.data.datasets[0].pointBackgroundColor = chartPoints.map(point =>
        themeColor(`--${classifyReading(point.soil_status)}-color`)
    );
    chart.data.datasets[1].data = chartPoints.map(() => 500);
    chart.data.datasets[2].data = chartPoints.map(() => 1020);
    chart.update("none");

    chartMessage.hidden = chartPoints.length > 0;
    if (!chartPoints.length) {
        chartMessage.textContent = connectionKnown && (!latestData || !latestData.connected)
            ? t("chartDisconnected")
            : t("chartNoData");
    }
}

function renderDashboardData(data) {
    connection.textContent = t(data.connected ? "connected" : "disconnected");
    connection.className = data.connected ? "connected" : "disconnected";
    connectionDot.className = data.connected ? "status-dot connected" : "status-dot disconnected";

    if (data.connected) {
        connectionError.textContent = "";
        connectionError.removeAttribute("title");
    } else {
        connectionError.textContent = data.error === "Waiting for Arduino data..."
            ? t("waitingArduino")
            : t("connectionProblem");
        connectionError.title = data.error || "";
    }

    document.getElementById("moisture").textContent = data.moisture ?? "--";
    document.getElementById("raw").textContent = data.raw ?? "--";
    document.getElementById("latestGraphValue").textContent = data.raw ?? "--";

    const soil = document.getElementById("soil");
    soil.textContent = translateCondition(data.soil_status);
    soil.className = "card-value condition " + String(data.soil_status || "").toLowerCase();

    const pump = document.getElementById("pump");
    const pumpStatus = String(data.pump || "OFF").toUpperCase();
    pump.textContent = pumpStatus === "ON" ? t("on") : pumpStatus === "OFF" ? t("off") : pumpStatus;
    pump.className = pumpStatus === "ON" ? "card-value on" : "card-value off";

    document.getElementById("safety").textContent = data.safety_lockout ? t("yes") : t("no");
    document.getElementById("updated").textContent = new Date().toLocaleTimeString(
        translations[currentLanguage].locale
    );
}

function updateDashboardData(data) {
    latestData = data;
    connectionKnown = true;
    renderDashboardData(data);

    (data.history || []).forEach(point => {
        if (point.id <= lastSequence) return;
        lastSequence = point.id;
        chartPoints.push(point);
    });
    renderChart();
}

function applyLanguage() {
    const language = translations[currentLanguage];
    document.documentElement.lang = language.locale;
    document.title = t("documentTitle");

    document.querySelectorAll("[data-i18n]").forEach(element => {
        element.textContent = t(element.dataset.i18n);
    });
    document.querySelectorAll("[data-i18n-aria-label]").forEach(element => {
        element.setAttribute("aria-label", t(element.dataset.i18nAriaLabel));
    });
    languageSelect.setAttribute("aria-label", t("languageLabel"));

    updateThemeButton();
    updateChartLanguage();
    if (latestData) {
        renderDashboardData(latestData);
    } else if (connectionKnown) {
        connection.textContent = t("disconnected");
        connection.className = "disconnected";
        connectionDot.className = "status-dot disconnected";
        connectionError.textContent = t("dashboardUnavailable");
    }
    renderChart();
}

function setLanguage(language, persist) {
    currentLanguage = Object.prototype.hasOwnProperty.call(translations, language) ? language : "en";
    languageSelect.value = currentLanguage;
    applyLanguage();
    if (persist) {
        try {
            localStorage.setItem("smartPlantLanguage", currentLanguage);
        } catch (error) {
            console.warn("Could not save the selected language.", error);
        }
    }
}

async function pollDashboard() {
    const params = new URLSearchParams({
        minutes: String(selectedMinutes),
        after: String(lastSequence)
    });

    try {
        const response = await fetch(`/api/data?${params}`, { cache: "no-store" });
        if (!response.ok) throw new Error(`Server returned ${response.status}`);
        updateDashboardData(await response.json());
    } catch (error) {
        connectionKnown = true;
        connection.textContent = t("disconnected");
        connection.className = "disconnected";
        connectionDot.className = "status-dot disconnected";
        connectionError.textContent = t("dashboardUnavailable");
        connectionError.title = error.message;
        renderChart();
    } finally {
        window.setTimeout(pollDashboard, 1000);
    }
}

document.getElementById("themeToggle").addEventListener("click", () => {
    setTheme(currentTheme === "night" ? "day" : "night", true);
});

languageSelect.addEventListener("change", () => {
    setLanguage(languageSelect.value, true);
});

timeFilter.addEventListener("change", () => {
    selectedMinutes = Number(timeFilter.value);
    lastSequence = 0;
    chartPoints.length = 0;
    renderChart();
});

let savedTheme = "day";
let savedLanguage = "en";
try {
    savedTheme = localStorage.getItem("smartPlantTheme") === "night" ? "night" : "day";
    const storedLanguage = localStorage.getItem("smartPlantLanguage");
    if (storedLanguage && Object.prototype.hasOwnProperty.call(translations, storedLanguage)) {
        savedLanguage = storedLanguage;
    }
} catch (error) {
    console.warn("Could not restore dashboard preferences.", error);
}

setLanguage(savedLanguage, false);
setTheme(savedTheme, false);
createChart();
renderChart();
pollDashboard();
