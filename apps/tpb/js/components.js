'use strict';
// ═══ ICON ════════════════════════════════════════════════
const Ico = ({
  name,
  size = 18,
  cls = ''
}) => /*#__PURE__*/$h("span", {
  style: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  }
}, /*#__PURE__*/$h("svg", {
  className: cls,
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: "2",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": "true",
  dangerouslySetInnerHTML: {
    __html: window.KU_ICONS[name] || ''
  }
}));

// ═══ NOTIFICATION ═════════════════════════════════════════
let notifTimer;
const Notif = ({
  notif,
  setNotif
}) => {
  useEffect(() => {
    if (!notif) return;
    clearTimeout(notifTimer);
    notifTimer = setTimeout(() => setNotif(null), 3200);
  }, [notif]);
  if (!notif) return null;
  return /*#__PURE__*/$h("div", {
    className: `notif notif-${notif.type}`
  }, /*#__PURE__*/$h(Ico, {
    name: notif.type === 'success' ? 'CheckCircle' : notif.type === 'error' ? 'XCircle' : 'Info',
    size: 15
  }), notif.msg);
};
