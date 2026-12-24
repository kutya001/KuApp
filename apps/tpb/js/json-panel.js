'use strict';
// ═══ JSON PANEL ══════════════════════════════════════════
const JsonPanel = ({
  json,
  onChange,
  editing,
  setEditing,
  onApply,
  error
}) => {
  const preRef = useRef(null);
  return /*#__PURE__*/$h("div", {
    style: {
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      background: 'var(--bg)',
      padding: '16px',
      gap: '12px'
    }
  }, /*#__PURE__*/$h("div", {
    style: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexShrink: 0,
      gap: 8
    }
  }, /*#__PURE__*/$h("div", null, /*#__PURE__*/$h("div", {
    className: "title-font",
    style: {
      fontSize: 13,
      color: 'var(--text)',
      fontWeight: 600,
      display: 'flex',
      alignItems: 'center',
      gap: 6
    }
  }, /*#__PURE__*/$h(Ico, {
    name: "Code2",
    size: 15
  }), "Live JSON"), /*#__PURE__*/$h("div", {
    style: {
      fontSize: 11,
      color: 'var(--text3)',
      marginTop: 2
    }
  }, "Формат плеера")), /*#__PURE__*/$h("div", {
    style: {
      display: 'flex',
      gap: 6
    }
  }, /*#__PURE__*/$h("button", {
    className: "btn btn-ghost btn-sm",
    onClick: () => window.open(location.pathname + '?view=json', '_blank'),
    title: "Открыть в новом окне"
  }, /*#__PURE__*/$h(Ico, {
    name: "ExternalLink",
    size: 13
  })), editing ? /*#__PURE__*/$h("button", {
    className: "btn btn-success btn-sm",
    onClick: onApply
  }, /*#__PURE__*/$h(Ico, {
    name: "Check",
    size: 13
  }), "Применить") : /*#__PURE__*/$h("button", {
    className: "btn btn-ghost btn-sm",
    onClick: () => setEditing(true)
  }, /*#__PURE__*/$h(Ico, {
    name: "Pencil",
    size: 13
  }), "Изменить"))), error && /*#__PURE__*/$h("div", {
    style: {
      background: 'rgba(248,113,113,.1)',
      border: '1px solid rgba(248,113,113,.2)',
      borderRadius: 8,
      padding: '8px 12px',
      fontSize: 12,
      color: 'var(--red)',
      flexShrink: 0
    }
  }, error), /*#__PURE__*/$h("div", {
    className: "json-container",
    style: {
      border: `1.5px solid ${editing ? 'var(--accent)' : 'var(--border)'}`,
      flex: 1
    }
  }, /*#__PURE__*/$h("textarea", {
    className: "json-ta",
    spellCheck: "false",
    value: json,
    readOnly: !editing,
    onChange: e => onChange(e.target.value),
    onScroll: e => {
      if (preRef.current) {
        preRef.current.scrollTop = e.target.scrollTop;
        preRef.current.scrollLeft = e.target.scrollLeft;
      }
    }
  }), /*#__PURE__*/$h("pre", {
    className: "json-pre",
    ref: preRef,
    "aria-hidden": true
  }, /*#__PURE__*/$h("code", {
    dangerouslySetInnerHTML: {
      __html: hlJson(json)
    }
  }))));
};
