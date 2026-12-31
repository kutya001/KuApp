'use strict';
// ═══ MAIN APP ═════════════════════════════════════════════
const App = () => {
  const [programs, setPrograms] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [notif, setNotif] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState('editor'); // editor | json | sidebar
  const [mainTab, setMainTab] = useState('editor'); // editor | workouts-index | games-index

  // JSON editor
  const [rawJson, setRawJson] = useState('');
  const [jsonEditing, setJsonEditing] = useState(false);
  const [jsonError, setJsonError] = useState(null);
  const [showJsonCol, setShowJsonCol] = useState(false);

  // Editor UI
  const [collapsed, setCollapsed] = useState({});
  const [detailsOpen, setDetailsOpen] = useState({});

  // Sync
  const [sync, setSync] = useState({
    saving: false,
    loadingList: false,
    loadingProg: false,
    deleting: false
  });

  // Drag & drop
  const dragEx = useRef(null);
  const dragExTo = useRef(null);
  const [draggingEx, setDraggingEx] = useState(null);
  const dragStep = useRef(null);
  const dragStepTo = useRef(null);
  const [draggingStep, setDraggingStep] = useState(null);
  const notify = (type, msg) => setNotif({
    type,
    msg
  });
  useEffect(() => {
    try {
      const p = localStorage.getItem('cms_programs');
      const list = p ? JSON.parse(p) : null;
      if (Array.isArray(list)) setPrograms(list.filter(x => x && x.id && x.filename));
      localStorage.removeItem('cms_cfg'); // здесь лежал токен GitHub — он больше не нужен
    } catch (e) {}
  }, []);
  const kept = useRef(false);      // список уже был не пуст: пустым он стал, потому что удалили последнюю программу
  useEffect(() => {
    if (programs.length) kept.current = true;
    if (kept.current) lsSet('cms_programs', JSON.stringify(programs));
  }, [programs]);
  const active = programs.find(p => p.id === activeId);
  // Кнопка «Назад» телефона: один шаг назад; false — мы на главном экране, платформа закроет приложение.
  // Список программ и правки в них сохраняются сами; неприменённая правка JSON при закрытии панели остаётся в ней.
  window.kuBack = () => {
    const phone = window.innerWidth < 768, step = f => { ReactDOM.flushSync(f); return true; };
    if (phone && (sidebarOpen || mobileTab === 'sidebar')) return step(() => { setSidebarOpen(false); setMobileTab('editor'); });
    if (mainTab !== 'editor') return step(() => setMainTab('editor'));
    if (showJsonCol && active || phone && mobileTab === 'json') return step(() => { setShowJsonCol(false); setMobileTab('editor'); });
    if (!active) return false;
    if (!jsonEditing) return step(() => setActiveId(null));
    KuArcade.confirm('Правка JSON не применена и пропадёт.', { title: 'ЗАКРЫТЬ ПРОГРАММУ?', ok: 'Закрыть', cancel: 'Остаться' }).then(ok => { if (ok) { setJsonEditing(false); setActiveId(null); } });
    return true;
  };
  useEffect(() => {
    if (active && !jsonEditing) {
      const j = JSON.stringify(toGH(active), null, 2);
      setRawJson(j);
      lsSet('cms_live_json', j);
    }
  }, [active, jsonEditing]);
  const updateActive = upd => setPrograms(p => p.map(x => x.id === activeId ? {
    ...x,
    ...upd
  } : x));

  // STATS
  const stats = useMemo(() => {
    if (!active) return {
      time: 0,
      sets: 0,
      blocks: 0
    };
    let time = 0,
      sets = 0;
    (active.exercises || []).forEach(ex => (ex.steps || []).forEach(s => {
      time += +s.time || 0;
      if (s.type === 'work') sets++;
    }));
    return {
      time,
      sets,
      blocks: (active.exercises || []).length
    };
  }, [active]);
  const exStats = ex => {
    let time = 0,
      sets = 0;
    (ex.steps || []).forEach(s => {
      time += +s.time || 0;
      if (s.type === 'work') sets++;
    });
    return {
      time,
      sets
    };
  };

  // EXERCISES
  const addEx = () => {
    const e = newEx();
    updateActive({
      exercises: [...(active.exercises || []), e]
    });
    setCollapsed(p => ({
      ...p,
      [e.id]: false
    }));
  };
  const removeEx = id => updateActive({
    exercises: active.exercises.filter(e => e.id !== id)
  });
  const updateExName = (id, v) => updateActive({
    exercises: active.exercises.map(e => e.id === id ? {
      ...e,
      name: v
    } : e)
  });
  const updateExDetail = (id, f, v) => updateActive({
    exercises: active.exercises.map(e => e.id === id ? {
      ...e,
      details: {
        ...e.details,
        [f]: v
      }
    } : e)
  });

  // STEPS
  const addStep = (exId, type = 'work') => {
    const s = {
      id: uid(),
      type,
      phase: type === 'rest' ? 'Отдых' : type === 'prep' ? 'Подготовка' : 'Подход',
      time: 60,
      voiceTxt: ''
    };
    updateActive({
      exercises: active.exercises.map(e => e.id === exId ? {
        ...e,
        steps: [...e.steps, s]
      } : e)
    });
  };
  const updateStep = (exId, sId, f, v) => updateActive({
    exercises: active.exercises.map(e => e.id === exId ? {
      ...e,
      steps: e.steps.map(s => s.id === sId ? {
        ...s,
        [f]: v
      } : s)
    } : e)
  });
  const removeStep = (exId, sId) => updateActive({
    exercises: active.exercises.map(e => e.id === exId ? {
      ...e,
      steps: e.steps.filter(s => s.id !== sId)
    } : e)
  });
  const genSteps = (exId, sets, work, rest) => {
    const steps = [{
      id: uid(),
      type: 'prep',
      phase: 'Подготовка',
      time: 15,
      voiceTxt: 'Приготовьтесь'
    }];
    for (let i = 1; i <= sets; i++) {
      steps.push({
        id: uid(),
        type: 'work',
        phase: `Подход ${i}`,
        time: +work,
        voiceTxt: i === 1 ? 'Начали' : ''
      });
      if (i < sets && rest > 0) steps.push({
        id: uid(),
        type: 'rest',
        phase: 'Отдых',
        time: +rest,
        voiceTxt: 'Отдых'
      });
    }
    updateActive({
      exercises: active.exercises.map(e => e.id === exId ? {
        ...e,
        steps
      } : e)
    });
  };

  // D&D exercises
  const exDragStart = (e, i) => {
    dragEx.current = i;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', i + '');
    setTimeout(() => setDraggingEx(i), 0);
  };
  const exDragEnd = () => {
    setDraggingEx(null);
    if (dragEx.current !== null && dragExTo.current !== null && dragEx.current !== dragExTo.current) {
      const a = [...active.exercises];
      const [item] = a.splice(dragEx.current, 1);
      a.splice(dragExTo.current, 0, item);
      updateActive({
        exercises: a
      });
    }
    dragEx.current = null;
    dragExTo.current = null;
  };

  // D&D steps
  const stepDragStart = (e, exId, i) => {
    dragStep.current = {
      exId,
      i
    };
    e.dataTransfer.setData('text/plain', i + '');
    setTimeout(() => setDraggingStep({
      exId,
      i
    }), 0);
  };
  const stepDragEnd = exId => {
    setDraggingStep(null);
    if (dragStep.current && dragStepTo.current && dragStep.current.exId === exId && dragStepTo.current.exId === exId && dragStep.current.i !== dragStepTo.current.i) {
      const eI = active.exercises.findIndex(e => e.id === exId);
      const s = [...active.exercises[eI].steps];
      const [item] = s.splice(dragStep.current.i, 1);
      s.splice(dragStepTo.current.i, 0, item);
      updateActive({
        exercises: active.exercises.map(e => e.id === exId ? {
          ...e,
          steps: s
        } : e)
      });
    }
    dragStep.current = null;
    dragStepTo.current = null;
  };

  // ОБЛАКО
  const loadIndex = async () => {
    const f = await CloudDocs.read('workouts/index.json');
    return { list: Array.isArray(f?.data) ? f.data : [], ver: f?.ver ?? null };
  };
  const entryFile = m => typeof m === 'string' ? m : m.file || m.filename;
  const fetchList = async () => {
    if (programs.some(p => p.exercises) && !(await KuArcade.confirm('Список загрузится заново. Несохранённые правки программ пропадут.', { title: 'ОБНОВИТЬ СПИСОК', ok: 'Загрузить' }))) return;
    setSync(s => ({ ...s, loadingList: true }));
    try {
      const { list } = await loadIndex();
      const files = new Map(list.map(m => [entryFile(m), typeof m === 'object' ? m : {}]).filter(([f]) => f));
      const vers = new Map();
      for (const f of await CloudDocs.workoutFiles()) {
        vers.set(f.name, f.ver);
        if (!files.has(f.name)) files.set(f.name, {});
      }
      const progs = [...files].map(([filename, meta]) => ({
        id: meta.id || uid(),
        title: meta.title || filename.replace('.json', '').replace(/_/g, ' '),
        filename,
        description: meta.description || '',
        fileSha: vers.get(filename) ?? null
      }));
      setPrograms(progs);
      setActiveId(null);
      notify('success', `Загружено: ${progs.length} программ`);
    } catch (e) {
      notify('error', e.message);
    }
    setSync(s => ({ ...s, loadingList: false }));
  };
  const selectProg = async prog => {
    setActiveId(prog.id);
    setSidebarOpen(false);
    setJsonEditing(false);
    setCollapsed({});
    setMainTab('editor');
    if (mobileTab === 'sidebar') setMobileTab('editor');
    if (prog.exercises) return;
    setSync(s => ({ ...s, loadingProg: true }));
    try {
      const f = await CloudDocs.read(`workouts/${prog.filename}`);
      setPrograms(p => p.map(x => x.id === prog.id ? { ...x, ...(f ? fromGH(f.data) : { exercises: [] }), fileSha: f?.ver ?? null } : x));
      if (!f) notify('info', 'Файл не найден — начните программу с нуля');
    } catch (e) {
      notify('error', e.message);
    }
    setSync(s => ({ ...s, loadingProg: false }));
  };
  const saveProg = async () => {
    if (!CloudDocs.canWrite()) {
      notify('error', NEED_ADMIN);
      return;
    }
    setSync(s => ({ ...s, saving: true }));
    try {
      const ver = await CloudDocs.write(`workouts/${active.filename}`, toGH(active), active.fileSha);
      updateActive({ fileSha: ver });
      const { list, ver: idxVer } = await loadIndex();
      const entry = { id: active.id, title: active.title, file: active.filename, description: active.description };
      const ei = list.findIndex(m => typeof m === 'object' ? m.id === active.id || m.file === active.filename : m === active.filename);
      if (ei > -1) list[ei] = { ...(typeof list[ei] === 'object' ? list[ei] : {}), ...entry };else list.push(entry);
      await CloudDocs.write('workouts/index.json', list, idxVer);
      notify('success', 'Сохранено: программа уже видна в Тренере');
    } catch (e) {
      notify('error', e.message);
    }
    setSync(s => ({ ...s, saving: false }));
  };
  const deleteProg = async () => {
    const inCloud = CloudDocs.canWrite();
    if (!(await KuArcade.confirm(inCloud ? `Удалить «${active.title}» у всех?` : `Убрать «${active.title}» из списка на этом устройстве?`, {
      title: 'УДАЛЕНИЕ',
      ok: 'Удалить',
      danger: true
    }))) return;
    setSync(s => ({ ...s, deleting: true }));
    try {
      if (inCloud) {
        const { list, ver } = await loadIndex();
        const rest = list.filter(m => entryFile(m) !== active.filename && (typeof m !== 'object' || m.id !== active.id));
        if (rest.length < list.length) await CloudDocs.write('workouts/index.json', rest, ver);
        await CloudDocs.remove(`workouts/${active.filename}`, active.fileSha);
      }
      setPrograms(p => p.filter(x => x.id !== active.id));
      setActiveId(null);
      notify('success', 'Удалено');
    } catch (e) {
      notify('error', e.message);
    }
    setSync(s => ({ ...s, deleting: false }));
  };
  const applyJson = () => {
    try {
      const full = JSON.parse(rawJson);
      if (!Array.isArray(full?.programs?.[0]?.protocol)) throw new Error('нет programs → protocol, шаги программы пропали бы');
      updateActive(fromGH(full));
      setJsonEditing(false);
      setJsonError(null);
      notify('success', 'JSON применён');
    } catch (e) {
      setJsonError(`JSON не подходит: ${e.message}`);
    }
  };
  const collapseAll = () => {
    const any = active.exercises.some(e => !collapsed[e.id]);
    const next = {};
    active.exercises.forEach(e => next[e.id] = any);
    setCollapsed(next);
  };
  const STEP_COLORS = {
    prep: {
      label: 'Подготовка',
      color: 'var(--yellow)'
    },
    work: {
      label: 'Работа',
      color: 'var(--blue)'
    },
    rest: {
      label: 'Отдых',
      color: 'var(--green)'
    },
    finish: {
      label: 'Финиш',
      color: 'var(--red)'
    }
  };

  // ── SIDEBAR ──────────────────────────────────────────────
  const Sidebar = () => /*#__PURE__*/$h("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      background: 'var(--bg)',
      borderRight: '1px solid var(--border)'
    }
  }, /*#__PURE__*/$h("div", {
    className: 'cms-head',
    style: {
      padding: '14px 16px',
      borderBottom: '1px solid var(--border)',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexShrink: 0
    }
  }, /*#__PURE__*/$h("div", {
    className: "title-font",
    style: {
      fontSize: 14,
      fontWeight: 700,
      color: 'var(--text)',
      display: 'flex',
      alignItems: 'center',
      gap: 7
    }
  }, /*#__PURE__*/$h(Ico, {
    name: "Dumbbell",
    size: 16
  }), "CMS"), /*#__PURE__*/$h("div", {
    style: {
      display: 'flex',
      gap: 4
    }
  }, /*#__PURE__*/$h("button", {
    className: "btn-icon desktop-only",
    onClick: () => setSidebarOpen(false)
  }, /*#__PURE__*/$h(Ico, {
    name: "X",
    size: 18
  })))), /*#__PURE__*/$h("div", {
    style: {
      padding: '8px 10px',
      borderBottom: '1px solid var(--border)',
      display: 'flex',
      gap: 4,
      flexShrink: 0
    }
  }, /*#__PURE__*/$h("button", {
    className: `tab-btn ${mainTab === 'editor' ? 'active' : ''}`,
    style: {
      fontSize: 12,
      padding: '6px 10px'
    },
    onClick: () => setMainTab('editor')
  }, "Программы"), /*#__PURE__*/$h("button", {
    className: `tab-btn ${mainTab === 'workouts-index' ? 'active' : ''}`,
    style: {
      fontSize: 12,
      padding: '6px 10px'
    },
    onClick: () => {
      setMainTab('workouts-index');
      setSidebarOpen(false);
    }
  }, "workouts/"), /*#__PURE__*/$h("button", {
    className: `tab-btn ${mainTab === 'games-index' ? 'active' : ''}`,
    style: {
      fontSize: 12,
      padding: '6px 10px'
    },
    onClick: () => {
      setMainTab('games-index');
      setSidebarOpen(false);
    }
  }, "apps/")), mainTab === 'editor' && /*#__PURE__*/$h(React.Fragment, null, /*#__PURE__*/$h("div", {
    style: {
      padding: '10px',
      display: 'flex',
      gap: 6,
      flexShrink: 0
    }
  }, /*#__PURE__*/$h("button", {
    className: "btn btn-primary",
    style: {
      flex: 1,
      justifyContent: 'center'
    },
    onClick: () => {
      const p = newProg();
      setPrograms(x => [...x, p]);
      setActiveId(p.id);
      setSidebarOpen(false);
      setMainTab('editor');
    }
  }, /*#__PURE__*/$h(Ico, {
    name: "Plus",
    size: 15
  }), "Создать"), /*#__PURE__*/$h("button", {
    className: "btn btn-ghost btn-sm",
    onClick: fetchList,
    disabled: sync.loadingList,
    title: "Загрузить список программ"
  }, /*#__PURE__*/$h(Ico, {
    name: "RefreshCw",
    size: 15,
    cls: sync.loadingList ? 'spin' : ''
  }))), /*#__PURE__*/$h("div", {
    style: {
      flex: 1,
      overflowY: 'auto',
      padding: '0 8px 8px'
    }
  }, programs.length === 0 && /*#__PURE__*/$h("div", {
    style: {
      textAlign: 'center',
      padding: '32px 16px',
      color: 'var(--text3)',
      fontSize: 13
    }
  }, "Нет программ.", /*#__PURE__*/$h("br", null), "Создайте новую или загрузите список."), programs.map(p => /*#__PURE__*/$h("div", {
    key: p.id,
    className: `prog-item ${activeId === p.id && mainTab === 'editor' ? 'active' : ''}`,
    onClick: () => selectProg(p)
  }, /*#__PURE__*/$h("div", {
    style: {
      fontSize: 13,
      fontWeight: 600,
      marginBottom: 2,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, p.title || 'Без названия'), /*#__PURE__*/$h("div", {
    className: "mono",
    style: {
      fontSize: 11,
      color: 'var(--text3)',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      display: 'flex',
      alignItems: 'center',
      gap: 4
    }
  }, !p.exercises && /*#__PURE__*/$h(Ico, {
    name: "Cloud",
    size: 11
  }), p.filename))))));

  // ── EDITOR ────────────────────────────────────────────────
  const Editor = () => {
    if (sync.loadingProg) return /*#__PURE__*/$h("div", {
      style: {
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: 12,
        color: 'var(--text3)'
      }
    }, /*#__PURE__*/$h(Ico, {
      name: "Loader2",
      size: 40,
      cls: "spin"
    }), /*#__PURE__*/$h("span", null, "Загрузка..."));
    if (!active) return /*#__PURE__*/$h("div", {
      style: {
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: 16,
        color: 'var(--text3)'
      }
    }, /*#__PURE__*/$h("div", {
      style: {
        width: 72,
        height: 72,
        background: 'var(--bg3)',
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }
    }, /*#__PURE__*/$h(Ico, {
      name: "FileJson",
      size: 32
    })), /*#__PURE__*/$h("div", {
      style: {
        textAlign: 'center'
      }
    }, /*#__PURE__*/$h("div", {
      style: {
        fontSize: 16,
        fontWeight: 600,
        color: 'var(--text2)',
        marginBottom: 4
      }
    }, "Выберите программу"), /*#__PURE__*/$h("div", {
      style: {
        fontSize: 13
      }
    }, "или создайте новую")), /*#__PURE__*/$h("button", {
      className: "btn btn-ghost",
      onClick: () => setSidebarOpen(true)
    }, /*#__PURE__*/$h(Ico, {
      name: "Menu",
      size: 16
    }), "Открыть список"));
    return /*#__PURE__*/$h("div", {
      style: {
        flex: 1,
        overflowY: 'auto',
        padding: '16px'
      }
    }, /*#__PURE__*/$h("div", {
      style: {
        maxWidth: 780,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 16
      }
    }, /*#__PURE__*/$h("div", {
      style: {
        background: 'var(--bg2)',
        border: '1px solid var(--border)',
        borderRadius: 16,
        padding: '16px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: 12
      }
    }, /*#__PURE__*/$h("input", {
      className: "inp",
      style: {
        background: 'transparent',
        border: 'none',
        borderBottom: '1.5px solid var(--border)',
        borderRadius: 0,
        padding: '4px 0',
        fontSize: 20,
        fontWeight: 700,
        fontFamily: 'Unbounded,sans-serif'
      },
      value: active.title,
      onChange: e => updateActive({
        title: e.target.value
      }),
      placeholder: "Название программы"
    }), /*#__PURE__*/$h("div", {
      style: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8
      }
    }, /*#__PURE__*/$h("div", {
      className: "stat-pill"
    }, /*#__PURE__*/$h(Ico, {
      name: "Clock",
      size: 13
    }), "Время: ", fmtTime(stats.time)), /*#__PURE__*/$h("div", {
      className: "stat-pill"
    }, /*#__PURE__*/$h(Ico, {
      name: "Activity",
      size: 13
    }), "Подходов: ", stats.sets), /*#__PURE__*/$h("div", {
      className: "stat-pill"
    }, /*#__PURE__*/$h(Ico, {
      name: "Layers",
      size: 13
    }), "Блоков: ", stats.blocks)), /*#__PURE__*/$h("div", {
      style: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))',
        gap: 12
      }
    }, /*#__PURE__*/$h("div", null, /*#__PURE__*/$h("div", {
      style: {
        fontSize: 11,
        color: 'var(--text3)',
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '.4px',
        marginBottom: 6
      }
    }, "Имя файла"), /*#__PURE__*/$h("input", {
      className: "inp mono",
      style: {
        fontSize: 12
      },
      value: active.filename,
      onChange: e => updateActive({
        filename: e.target.value
      }),
      placeholder: "file_name.json"
    }))), /*#__PURE__*/$h("div", null, /*#__PURE__*/$h("div", {
      style: {
        fontSize: 11,
        color: 'var(--text3)',
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '.4px',
        marginBottom: 6
      }
    }, "Описание"), /*#__PURE__*/$h("textarea", {
      className: "inp",
      style: {
        resize: 'vertical',
        minHeight: 64,
        fontSize: 13
      },
      value: active.description,
      onChange: e => updateActive({
        description: e.target.value
      }),
      placeholder: "Описание тренировки..."
    }))), /*#__PURE__*/$h("div", {
      style: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center'
      }
    }, /*#__PURE__*/$h("div", {
      style: {
        fontSize: 14,
        fontWeight: 700,
        display: 'flex',
        alignItems: 'center',
        gap: 8
      }
    }, /*#__PURE__*/$h(Ico, {
      name: "ListChecks",
      size: 16,
      cls: "text-accent"
    }), "Блоки и упражнения"), /*#__PURE__*/$h("button", {
      className: "btn btn-ghost btn-sm",
      onClick: collapseAll,
      disabled: !active.exercises
    }, /*#__PURE__*/$h(Ico, {
      name: "UnfoldVertical",
      size: 13
    }), "Свернуть/Развернуть")), !active.exercises && !sync.loadingProg && $h("button", {      // без блоков из базы новый блок сохранился бы вместо всей программы
      className: "btn btn-ghost",
      onClick: () => selectProg(active)
    }, "Программа не загрузилась. Нажмите, чтобы повторить"), (active.exercises || []).map((ex, idx) => {
      const isC = collapsed[ex.id];
      const es = exStats(ex);
      return /*#__PURE__*/$h("div", {
        key: ex.id,
        className: `ex-card ${draggingEx === idx ? 'is-dragging' : ''}`,
        onDragOver: e => {
          e.preventDefault();
          dragExTo.current = idx;
        }
      }, /*#__PURE__*/$h("div", {
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '12px 14px',
          borderBottom: isC ? 'none' : '1px solid var(--border)',
          flexWrap: 'wrap'
        }
      }, /*#__PURE__*/$h("div", {
        className: "drag-handle btn-icon",
        draggable: true,
        onDragStart: e => exDragStart(e, idx),
        onDragEnd: exDragEnd
      }, /*#__PURE__*/$h(Ico, {
        name: "GripVertical",
        size: 18
      })), /*#__PURE__*/$h("div", {
        style: {
          width: 26,
          height: 26,
          borderRadius: '50%',
          background: 'var(--bg4)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 12,
          fontWeight: 700,
          color: 'var(--text2)',
          flexShrink: 0
        }
      }, idx + 1), /*#__PURE__*/$h("div", {
        style: {
          flex: 1,
          minWidth: 0
        }
      }, /*#__PURE__*/$h("input", {
        style: {
          background: 'transparent',
          border: 'none',
          outline: 'none',
          color: 'var(--text)',
          fontFamily: 'Onest,sans-serif',
          fontSize: 16,
          fontWeight: 700,
          width: '100%'
        },
        value: ex.name,
        onChange: e => updateExName(ex.id, e.target.value),
        placeholder: "Название блока"
      }), /*#__PURE__*/$h("div", {
        style: {
          display: 'flex',
          gap: 10,
          marginTop: 3
        }
      }, /*#__PURE__*/$h("span", {
        style: {
          fontSize: 11,
          color: 'var(--text3)',
          display: 'flex',
          alignItems: 'center',
          gap: 3
        }
      }, /*#__PURE__*/$h(Ico, {
        name: "Clock",
        size: 11
      }), fmtTime(es.time)), /*#__PURE__*/$h("span", {
        style: {
          fontSize: 11,
          color: 'var(--text3)',
          display: 'flex',
          alignItems: 'center',
          gap: 3
        }
      }, /*#__PURE__*/$h(Ico, {
        name: "Activity",
        size: 11
      }), es.sets, " подх."))), /*#__PURE__*/$h("div", {
        style: {
          display: 'flex',
          gap: 4,
          alignItems: 'center',
          flexShrink: 0
        }
      }, /*#__PURE__*/$h("button", {
        className: "btn-icon",
        onClick: () => setCollapsed(p => ({
          ...p,
          [ex.id]: !p[ex.id]
        })),
        title: isC ? 'Развернуть' : 'Свернуть'
      }, /*#__PURE__*/$h(Ico, {
        name: isC ? 'ChevronDown' : 'ChevronUp',
        size: 18
      })), !isC && /*#__PURE__*/$h("button", {
        className: "btn-icon",
        style: {
          color: 'var(--red)'
        },
        onClick: () => removeEx(ex.id)
      }, /*#__PURE__*/$h(Ico, {
        name: "Trash2",
        size: 16
      })))), !isC && /*#__PURE__*/$h("div", {
        style: {
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10
        }
      }, /*#__PURE__*/$h("button", {
        style: {
          background: 'none',
          border: 'none',
          color: 'var(--accent)',
          fontSize: 12,
          fontWeight: 600,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          padding: 0,
          paddingLeft: 4
        },
        onClick: () => setDetailsOpen(p => ({
          ...p,
          [ex.id]: !p[ex.id]
        }))
      }, /*#__PURE__*/$h(Ico, {
        name: detailsOpen[ex.id] ? 'ChevronUp' : 'ChevronDown',
        size: 13
      }), detailsOpen[ex.id] ? 'Скрыть детали' : 'Детали (цель, позиция, движение)'), detailsOpen[ex.id] && /*#__PURE__*/$h("div", {
        style: {
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))',
          gap: 8,
          paddingLeft: 4,
          paddingBottom: 4
        }
      }, ['goal', 'start', 'move'].map(f => /*#__PURE__*/$h("div", {
        key: f
      }, /*#__PURE__*/$h("div", {
        style: {
          fontSize: 10,
          color: 'var(--text3)',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '.4px',
          marginBottom: 4
        }
      }, {
        goal: 'Цель',
        start: 'Позиция',
        move: 'Движение'
      }[f]), /*#__PURE__*/$h("input", {
        className: "inp",
        style: {
          fontSize: 12
        },
        value: ex.details?.[f] || '',
        onChange: e => updateExDetail(ex.id, f, e.target.value),
        placeholder: "..."
      })))), /*#__PURE__*/$h("div", {
        style: {
          display: 'flex',
          flexDirection: 'column',
          gap: 6
        }
      }, (ex.steps || []).map((s, si) => {
        const sc = STEP_COLORS[s.type] || STEP_COLORS.work;
        const isDS = draggingStep?.exId === ex.id && draggingStep?.si === si;
        return /*#__PURE__*/$h("div", {
          key: s.id,
          className: `step-row ${isDS ? 'is-dragging' : ''}`,
          onDragOver: e => {
            e.preventDefault();
            dragStepTo.current = {
              exId: ex.id,
              i: si
            };
          }
        }, /*#__PURE__*/$h("div", {
          className: "drag-handle btn-icon",
          draggable: true,
          onDragStart: e => stepDragStart(e, ex.id, si),
          onDragEnd: () => stepDragEnd(ex.id),
          style: {
            flexShrink: 0
          }
        }, /*#__PURE__*/$h(Ico, {
          name: "GripVertical",
          size: 14
        })), /*#__PURE__*/$h("select", {
          className: "inp",
          style: {
            width: 110,
            padding: '5px 8px',
            fontSize: 12,
            flexShrink: 0,
            border: 'none',
            color: sc.color,
            background: 'var(--bg4)',
            fontWeight: 600
          },
          value: s.type,
          onChange: e => updateStep(ex.id, s.id, 'type', e.target.value)
        }, /*#__PURE__*/$h("option", {
          value: "prep"
        }, "⏱ Подготовка"), /*#__PURE__*/$h("option", {
          value: "work"
        }, "💪 Работа"), /*#__PURE__*/$h("option", {
          value: "rest"
        }, "😴 Отдых"), /*#__PURE__*/$h("option", {
          value: "finish"
        }, "🏁 Финиш")), /*#__PURE__*/$h("input", {
          className: "inp",
          style: {
            width: 100,
            padding: '5px 8px',
            fontSize: 12,
            flexShrink: 0
          },
          value: s.phase,
          onChange: e => updateStep(ex.id, s.id, 'phase', e.target.value),
          placeholder: "Подход 1"
        }), /*#__PURE__*/$h("div", {
          style: {
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            flexShrink: 0
          }
        }, /*#__PURE__*/$h(Ico, {
          name: "Timer",
          size: 13,
          cls: ""
        }), /*#__PURE__*/$h("input", {
          className: "inp",
          style: {
            width: 54,
            padding: '5px 6px',
            fontSize: 12,
            textAlign: 'center'
          },
          type: "number",
          min: "0",
          value: s.time,
          onChange: e => updateStep(ex.id, s.id, 'time', e.target.value)
        }), /*#__PURE__*/$h("span", {
          style: {
            fontSize: 11,
            color: 'var(--text3)'
          }
        }, "с")), /*#__PURE__*/$h("div", {
          style: {
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            flex: 1,
            minWidth: 100
          }
        }, /*#__PURE__*/$h(Ico, {
          name: "Volume2",
          size: 13
        }), /*#__PURE__*/$h("input", {
          className: "inp",
          style: {
            fontSize: 12,
            padding: '5px 8px'
          },
          value: s.voiceTxt,
          onChange: e => updateStep(ex.id, s.id, 'voiceTxt', e.target.value),
          placeholder: "Текст озвучки..."
        })), /*#__PURE__*/$h("button", {
          className: "btn-icon",
          style: {
            color: 'var(--text3)',
            flexShrink: 0
          },
          onClick: () => removeStep(ex.id, s.id)
        }, /*#__PURE__*/$h(Ico, {
          name: "X",
          size: 15
        })));
      })), /*#__PURE__*/$h("div", {
        style: {
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          paddingLeft: 4
        }
      }, [['prep', '⏱ Разминка'], ['work', '💪 Подход'], ['rest', '😴 Отдых'], ['finish', '🏁 Финиш']].map(([t, l]) => /*#__PURE__*/$h("button", {
        key: t,
        className: "btn btn-ghost btn-sm",
        style: {
          fontSize: 11
        },
        onClick: () => addStep(ex.id, t)
      }, "+", l))), /*#__PURE__*/$h(StepGen, {
        onGenerate: (sets, work, rest) => genSteps(ex.id, sets, work, rest)
      })));
    }), /*#__PURE__*/$h("button", {
      style: {
        width: '100%',
        padding: '16px',
        border: '2px dashed var(--border)',
        borderRadius: 16,
        color: 'var(--text3)',
        background: 'transparent',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        fontSize: 14,
        fontWeight: 600,
        transition: 'all .15s'
      },
      onMouseEnter: e => {
        e.target.style.borderColor = 'var(--accent)';
        e.target.style.color = 'var(--accent)';
      },
      onMouseLeave: e => {
        e.target.style.borderColor = 'var(--border)';
        e.target.style.color = 'var(--text3)';
      },
      disabled: !active.exercises,
      onClick: addEx
    }, /*#__PURE__*/$h(Ico, {
      name: "Plus",
      size: 20
    }), "Добавить блок")));
  };

  // ── RENDER ────────────────────────────────────────────────
  return /*#__PURE__*/$h("div", {
    style: {
      display: 'flex',
      height: '100vh',
      overflow: 'hidden',
      position: 'relative'
    }
  }, /*#__PURE__*/$h(Notif, {
    notif: notif,
    setNotif: setNotif
  }), (sidebarOpen || window.innerWidth >= 768) && /*#__PURE__*/$h("div", {
    style: {
      width: 240,
      flexShrink: 0,
      height: '100%',
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
      zIndex: sidebarOpen ? 200 : 1,
      ...(window.innerWidth < 768 ? {
        position: 'fixed',
        top: 0,
        left: 0,
        bottom: 0,
        right: 0,
        width: '100%'
      } : {})
    }
  }, sidebarOpen && window.innerWidth < 768 && /*#__PURE__*/$h("div", {
    onClick: () => setSidebarOpen(false),
    style: {
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,.6)',
      zIndex: -1
    }
  }), /*#__PURE__*/$h("div", {
    style: {
      ...(window.innerWidth < 768 ? {
        width: '85%',
        maxWidth: 320,
        height: '100%',
        position: 'relative',
        zIndex: 1
      } : {
        width: '100%',
        height: '100%'
      })
    }
  }, /*#__PURE__*/$h(Sidebar, null))), /*#__PURE__*/$h("div", {
    style: {
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      minWidth: 0
    }
  }, active && mainTab === 'editor' && /*#__PURE__*/$h("div", {
    style: {
      background: 'var(--bg2)',
      borderBottom: '1px solid var(--border)',
      padding: '10px 14px',
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      flexShrink: 0,
      flexWrap: 'wrap'
    }
  }, /*#__PURE__*/$h("button", {
    className: "btn-icon",
    onClick: () => setSidebarOpen(true),
    style: {
      display: 'flex'
    }
  }, /*#__PURE__*/$h(Ico, {
    name: "Menu",
    size: 20
  })), /*#__PURE__*/$h("div", {
    style: {
      flex: 1,
      minWidth: 0,
      display: 'flex',
      alignItems: 'center',
      gap: 8
    }
  }, /*#__PURE__*/$h("div", {
    className: "mono",
    style: {
      fontSize: 11,
      color: 'var(--text3)',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, active.filename)), /*#__PURE__*/$h("div", {
    style: {
      display: 'flex',
      gap: 6,
      alignItems: 'center',
      flexWrap: 'wrap'
    }
  }, /*#__PURE__*/$h("button", {
    className: "btn btn-ghost btn-sm",
    onClick: () => setShowJsonCol(p => !p),
    title: "JSON Preview"
  }, /*#__PURE__*/$h(Ico, {
    name: "Code2",
    size: 14
  }), /*#__PURE__*/$h("span", {
    style: {
      display: 'none'
    }
  }, "JSON")), /*#__PURE__*/$h("button", {
    className: "btn btn-ghost btn-sm",
    onClick: saveProg,
    disabled: sync.saving || sync.loadingProg || !active.exercises
  }, /*#__PURE__*/$h(Ico, {
    name: sync.saving ? 'Loader2' : 'Save',
    size: 15,
    cls: sync.saving ? 'spin' : ''
  }), sync.saving ? 'Сохр...' : 'Сохранить'), /*#__PURE__*/$h("button", {
    className: "btn btn-danger btn-sm",
    onClick: deleteProg,
    title: 'Удалить программу',
    disabled: sync.deleting
  }, /*#__PURE__*/$h(Ico, {
    name: sync.deleting ? 'Loader2' : 'Trash2',
    size: 14,
    cls: sync.deleting ? 'spin' : ''
  })))), /*#__PURE__*/$h("div", {
    style: {
      flex: 1,
      display: 'flex',
      overflow: 'hidden'
    }
  }, mainTab === 'workouts-index' || mainTab === 'games-index' ? /*#__PURE__*/$h("div", {
    style: {
      flex: 1,
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column'
    }
  }, /*#__PURE__*/$h("div", {
    style: {
      padding: '12px 16px',
      borderBottom: '1px solid var(--border)',
      display: 'flex',
      gap: 8,
      alignItems: 'center',
      flexShrink: 0
    }
  }, /*#__PURE__*/$h("button", {
    className: "btn-icon",
    onClick: () => setSidebarOpen(true)
  }, /*#__PURE__*/$h(Ico, {
    name: "Menu",
    size: 18
  })), /*#__PURE__*/$h("div", {
    style: {
      display: 'flex',
      gap: 6
    }
  }, /*#__PURE__*/$h("button", {
    className: `tab-btn ${mainTab === 'workouts-index' ? 'active' : ''}`,
    style: {
      fontSize: 12
    },
    onClick: () => setMainTab('workouts-index')
  }, "workouts/index.json"), /*#__PURE__*/$h("button", {
    className: `tab-btn ${mainTab === 'games-index' ? 'active' : ''}`,
    style: {
      fontSize: 12
    },
    onClick: () => setMainTab('games-index')
  }, "apps/index.json"))), /*#__PURE__*/$h("div", {
    style: {
      flex: 1,
      overflow: 'hidden'
    }
  }, /*#__PURE__*/$h(IndexEditor, {
    notify: notify,
    indexKey: mainTab === 'workouts-index' ? 'workouts' : 'games'
  }))) : /*#__PURE__*/$h(React.Fragment, null, (mobileTab === 'editor' || window.innerWidth >= 768) && /*#__PURE__*/$h("div", {
    style: {
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden'
    }
  }, /*#__PURE__*/$h(Editor, null)), (showJsonCol || mobileTab === 'json') && active && /*#__PURE__*/$h("div", {
    style: {
      width: showJsonCol && window.innerWidth >= 768 ? 400 : '100%',
      borderLeft: '1px solid var(--border)',
      display: 'flex',
      flexDirection: 'column',
      flexShrink: 0,
      ...(mobileTab === 'json' && window.innerWidth < 768 ? {
        position: 'absolute',
        inset: 0,
        zIndex: 50
      } : {})
    }
  }, /*#__PURE__*/$h(JsonPanel, {
    json: rawJson,
    onChange: setRawJson,
    editing: jsonEditing,
    setEditing: setJsonEditing,
    onApply: applyJson,
    error: jsonError
  }))))), /*#__PURE__*/$h("nav", {
    className: "mobile-nav"
  }, /*#__PURE__*/$h("button", {
    className: `mobile-nav-btn ${mobileTab === 'sidebar' || sidebarOpen ? 'active' : ''}`,
    onClick: () => {
      setSidebarOpen(!sidebarOpen);
      setMobileTab('sidebar');
    }
  }, /*#__PURE__*/$h(Ico, {
    name: "Menu",
    size: 20
  }), /*#__PURE__*/$h("span", null, "Меню")), /*#__PURE__*/$h("button", {
    className: `mobile-nav-btn ${mobileTab === 'editor' && mainTab === 'editor' ? 'active' : ''}`,
    onClick: () => {
      setMobileTab('editor');
      setMainTab('editor');
      setSidebarOpen(false);
    }
  }, /*#__PURE__*/$h(Ico, {
    name: "Edit3",
    size: 20
  }), /*#__PURE__*/$h("span", null, "Редактор")), /*#__PURE__*/$h("button", {
    className: `mobile-nav-btn ${mobileTab === 'json' && mainTab === 'editor' ? 'active' : ''}`,
    onClick: () => {
      setMobileTab('json');
      setMainTab('editor');
      setSidebarOpen(false);
    }
  }, /*#__PURE__*/$h(Ico, {
    name: "Code2",
    size: 20
  }), /*#__PURE__*/$h("span", null, "JSON")), /*#__PURE__*/$h("button", {
    className: `mobile-nav-btn ${mainTab === 'workouts-index' ? 'active' : ''}`,
    onClick: () => {
      setMainTab('workouts-index');
      setSidebarOpen(false);
      setMobileTab('editor');
    }
  }, /*#__PURE__*/$h(Ico, {
    name: "List",
    size: 20
  }), /*#__PURE__*/$h("span", null, "Индексы"))));
};

// JSON VIEWER MODE
if (new URLSearchParams(location.search).get('view') === 'json') {
  const Viewer = () => {
    const [json, setJson] = useState(lsGet('cms_live_json') || '{}');
    useEffect(() => {
      const h = e => {
        if (e.key === 'cms_live_json') setJson(e.newValue);
      };
      window.addEventListener('storage', h);
      return () => window.removeEventListener('storage', h);
    }, []);
    const preRef = useRef(null);
    return /*#__PURE__*/$h("div", {
      style: {
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg)',
        padding: 16,
        gap: 12
      }
    }, /*#__PURE__*/$h("div", {
      className: "title-font",
      style: {
        fontSize: 14,
        fontWeight: 700,
        color: 'var(--text)',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexShrink: 0
      }
    }, /*#__PURE__*/$h("span", {
      style: {
        color: 'var(--accent)'
      }
    }, "◆"), "Live JSON — Внешнее окно"), /*#__PURE__*/$h("div", {
      className: "json-container",
      style: {
        flex: 1,
        border: '1px solid var(--border)'
      }
    }, /*#__PURE__*/$h("textarea", {
      className: "json-ta",
      readOnly: true,
      value: json,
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
  ReactDOM.createRoot(document.getElementById('root')).render(/*#__PURE__*/$h(Viewer, null));
} else {
  ReactDOM.createRoot(document.getElementById('root')).render(/*#__PURE__*/$h(App, null));
}
