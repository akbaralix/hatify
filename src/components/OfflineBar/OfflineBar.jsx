import { TbWifiOff } from "react-icons/tb";
import { useIsOnline } from "../../app/offline.js";
import "./OfflineBar.css";

/** Internet yo'qligini bildiradi: ko'rinayotgan ma'lumot oxirgi saqlangani bo'lishi mumkin. */
export default function OfflineBar() {
  const isOnline = useIsOnline();
  return (
    <div role="status">
      {!isOnline && (
        <p className="offline-bar">
          <TbWifiOff aria-hidden="true" />
          Internet yo'q, saqlangani ko'rsatilmoqda
        </p>
      )}
    </div>
  );
}
