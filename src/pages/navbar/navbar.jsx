import { VscLayoutSidebarLeftOff, VscLayoutSidebarLeft } from "react-icons/vsc";
import { NavLink } from "react-router-dom";
import { TbDiamond } from "react-icons/tb";
import { GoHome, GoTrophy, GoPerson } from "react-icons/go";
import { IoGameControllerOutline, IoGlobeOutline } from "react-icons/io5";
import { DEFAULT_USER_AVATAR as defaultAvatar } from "../../utils/defaultAvatars.js";
import logoOnDark from "../../assets/images/logo/logo-oq.png";
import logoOnLight from "../../assets/images/logo/logo-qora.png";
import { useTheme } from "../../theme/theme.js";
import { useAuthUser } from "../../hooks/useAuth.js";
import ThemeToggle from "../../components/ThemeToggle/ThemeToggle.jsx";
import ProBadge from "../../components/ProBadge/ProBadge.jsx";
import { SantaHat, SnowToggle } from "../../components/NewYear/NewYearDecor.jsx";
import "./navbar.css";

const NAV_ITEMS = [
  { name: "Bosh sahifa", short: "Bosh", Icon: GoHome, path: "/" },
  { name: "Ommaviy", short: "Ommaviy", Icon: IoGlobeOutline, path: "/ommaviy" },
  { name: "O'yinlar", short: "O'yinlar", Icon: IoGameControllerOutline, path: "/oyinlar" },
  { name: "Reytinglar", short: "Reyting", Icon: GoTrophy, path: "/reytinglar" },
  { name: "Profil", short: "Profil", Icon: GoPerson, path: "/profil" },
];

function getDisplayUser(user) {
  if (!user) return { profilePic: defaultAvatar, name: "Profil", isPro: false };
  return {
    profilePic: user.profilePic || defaultAvatar,
    isPro: Boolean(user.isPro),
    name: user.firstName || (user.name ? user.name.split(" ")[0] : "Profil"),
  };
}

function handleAvatarError(e) {
  e.currentTarget.onerror = null;
  e.currentTarget.src = defaultAvatar;
}

function Navbar({ isCollapsed, onToggle }) {
  const user = getDisplayUser(useAuthUser());
  // Qorong'i mavzuda oq, yorug' mavzuda qora logo ("Avtomatik" rejimda tizimga ergashadi)
  const { isDark } = useTheme();
  const headerLogo = isDark ? logoOnDark : logoOnLight;

  return (
    <>
      <aside
        className={`navbar ${isCollapsed ? "navbar--collapsed" : ""}`}
        aria-label="Asosiy menyu"
      >
        <div className="navbar-header">
          <NavLink to="/" className="navbar-logo" aria-label="Hatify bosh sahifa">
            <img src={headerLogo} alt="" draggable="false" />
            <SantaHat variant="mascot" />
          </NavLink>
          <SnowToggle plain className="navbar-sidebar-btn navbar-snow-toggle" />
          <button
            type="button"
            className="navbar-sidebar-btn"
            onClick={onToggle}
            aria-label={isCollapsed ? "Menyuni kengaytirish" : "Menyuni yig'ish"}
            aria-expanded={!isCollapsed}
            title={isCollapsed ? "Menyuni kengaytirish" : "Menyuni yig'ish"}
          >
            {isCollapsed ? <VscLayoutSidebarLeft /> : <VscLayoutSidebarLeftOff />}
          </button>
        </div>

        <nav className="navbar-item">
          {NAV_ITEMS.map(({ path, name, Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === "/"}
              className="navbar-link"
              title={isCollapsed ? name : undefined}
              aria-label={isCollapsed ? name : undefined}
            >
              <span className="navbar-icon" aria-hidden="true">
                <Icon />
              </span>
              {!isCollapsed && <span className="navbar-text">{name}</span>}
            </NavLink>
          ))}
          <NavLink
            to="/pro"
            className="navbar-link"
            title={isCollapsed ? "Pro" : undefined}
            aria-label={isCollapsed ? "Pro" : undefined}
          >
            <span className="navbar-icon" aria-hidden="true">
              <TbDiamond />
            </span>
            {!isCollapsed && <span className="navbar-text">Pro</span>}
          </NavLink>
        </nav>

        <div className="navbar-theme">
          <ThemeToggle variant="segmented" className="navbar-theme-full" />
          <ThemeToggle variant="icon" className="navbar-theme-compact" />
        </div>

        <div className="navbar-user-profil">
          <NavLink
            to="/profil"
            className="navbar-user"
            title={isCollapsed ? user.name : undefined}
          >
            <div className="navbar-user-img">
              <img
                src={user.profilePic}
                alt=""
                draggable="false"
                onError={handleAvatarError}
              />
            </div>
            {!isCollapsed && (
              <span className="pro-name">
                <span className="navbar-user-name">{user.name}</span>
                {user.isPro && <ProBadge />}
              </span>
            )}
          </NavLink>
        </div>
      </aside>

      <nav className="mobil-nav" aria-label="Pastki menyu">
        <div className="mobil-nav-menyu">
          {NAV_ITEMS.map(({ path, name, short, Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === "/"}
              className="mobil-nav-link"
              aria-label={name}
            >
              <span className="mobil-nav-icon" aria-hidden="true">
                <Icon />
              </span>
              <span className="mobil-nav-label" aria-hidden="true">
                {short}
              </span>
            </NavLink>
          ))}
        </div>
      </nav>
    </>
  );
}

export default Navbar;
