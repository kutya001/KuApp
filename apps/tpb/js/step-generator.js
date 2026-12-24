'use strict';
// ═══ STEP GENERATOR ══════════════════════════════════════
const StepGen = ({
  onGenerate
}) => {
  const [sets, setSets] = useState(3);
  const [work, setWork] = useState(60);
  const [rest, setRest] = useState(40);
  return /*#__PURE__*/$h("div", {
    className: "gen-row"
  }, /*#__PURE__*/$h("div", {
    className: "gen-field"
  }, /*#__PURE__*/$h("label", null, "Подходов"), /*#__PURE__*/$h("input", {
    type: "number",
    min: "1",
    value: sets,
    onChange: e => setSets(+e.target.value)
  })), /*#__PURE__*/$h("div", {
    className: "gen-field"
  }, /*#__PURE__*/$h("label", null, "Работа (с)"), /*#__PURE__*/$h("input", {
    type: "number",
    min: "0",
    value: work,
    onChange: e => setWork(+e.target.value)
  })), /*#__PURE__*/$h("div", {
    className: "gen-field"
  }, /*#__PURE__*/$h("label", null, "Отдых (с)"), /*#__PURE__*/$h("input", {
    type: "number",
    min: "0",
    value: rest,
    onChange: e => setRest(+e.target.value)
  })), /*#__PURE__*/$h("button", {
    className: "btn btn-ghost btn-sm",
    style: {
      marginLeft: 'auto'
    },
    onClick: () => onGenerate(sets, work, rest)
  }, /*#__PURE__*/$h(Ico, {
    name: "Wand2",
    size: 13
  }), "Авто-генерация"));
};
