/**
 * Internet bor-yo'qligini tez aniqlash.
 *
 * Tarmoq yo'qolganda WebSocket buni ba'zan daqiqalab sezmaydi, navigator.onLine esa faqat Wi-Fi'ning
 * o'zi uzilganini biladi (Wi-Fi bor, internet yo'q holatini emas). Shuning uchun brauzer hodisalariga
 * qo'shimcha ravishda saytning kichik statik faylini vaqti-vaqti bilan so'rab turamiz.
 */

const PROBE_URL = "/robots.txt";
const PROBE_TIMEOUT_MS = 5000;
const ONLINE_INTERVAL_MS = 5000;
const OFFLINE_INTERVAL_MS = 2500;
const CONFIRM_DELAY_MS = 500;
// Bitta sekin so'rov hali uzilish emas
const FAILURES_TO_OFFLINE = 2;

async function probeNetwork() {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), PROBE_TIMEOUT_MS);
  try {
    // Har qanday HTTP javob — tarmoq bor degani
    await fetch(`${PROBE_URL}?net=${Date.now()}`, { method: "HEAD", cache: "no-store", signal: abort.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @param {object} opts
 * @param {(online: boolean) => void} opts.onChange
 * @param {() => boolean} [opts.isAlive]  yaqinda serverdan ma'lumot kelgan — so'rov yuborish shart emas
 * @param {() => Promise<boolean>} [opts.probe]
 */
export function createNetworkMonitor({ onChange, isAlive = () => false, probe = probeNetwork }) {
  let online = true;
  let failures = 0;
  let timer = 0;
  let stopped = false;
  let run = 0;

  function schedule(ms) {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(check, ms);
  }

  function setOnline(value) {
    failures = 0;
    if (online === value) return;
    online = value;
    onChange(value);
  }

  async function check() {
    clearTimeout(timer);
    const id = ++run;
    const ok = (online && isAlive()) || (await probe());
    if (stopped || id !== run) return;
    if (ok) {
      setOnline(true);
    } else if (online) {
      failures += 1;
      if (failures < FAILURES_TO_OFFLINE) {
        schedule(CONFIRM_DELAY_MS);
        return;
      }
      setOnline(false);
    }
    schedule(online ? ONLINE_INTERVAL_MS : OFFLINE_INTERVAL_MS);
  }

  const onOffline = () => {
    run += 1; // yo'ldagi so'rov natijasi endi eskirgan
    setOnline(false);
    schedule(OFFLINE_INTERVAL_MS);
  };
  const onOnline = () => check();

  window.addEventListener("offline", onOffline);
  window.addEventListener("online", onOnline);
  schedule(ONLINE_INTERVAL_MS);

  return {
    stop() {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    },
  };
}
