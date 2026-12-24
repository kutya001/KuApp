'use strict';
// ═══ INDEX EDITOR ════════════════════════════════════════
const IndexEditor = ({
  notify,
  indexKey
}) => {
  const paths = {
    workouts: 'workouts/index.json',
    games: 'apps/index.json'
  };
  const path = paths[indexKey];
  const [raw, setRaw] = useState('');
  const [sha, setSha] = useState(null);
  const [parsed, setParsed] = useState(null); // null = ещё не загружено
  const [parseErr, setParseErr] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [jsonMode, setJsonMode] = useState(false);
  const [expandedCat, setExpandedCat] = useState({});
  const preRef = useRef(null);

  // Определяем формат: массив [] или объект с категориями {categories:[]}
  const isCatFormat = parsed !== null && !Array.isArray(parsed) && parsed?.categories;
  const isArrayFormat = Array.isArray(parsed);
  const load = async () => {
    setLoading(true);
    try {
      const f = await CloudDocs.read(path);
      if (!f) {
        const empty = indexKey === 'games' ? '{\n  "categories": []\n}' : '[]';
        setRaw(empty);
        setParsed(indexKey === 'games' ? {
          categories: []
        } : []);
        setSha(null);
        notify('info', 'Файл не найден — создан новый');
        setLoading(false);
        return;
      }
      const content = JSON.stringify(f.data, null, 2);
      setRaw(content);
      setSha(f.ver);
      try {
        const p = JSON.parse(content);
        setParsed(p);
        setParseErr(null);
      } catch (e) {
        setParseErr(e.message);
        setParsed([]);
      }
    } catch (e) {
      notify('error', e.message);
    }
    setLoading(false);
  };
  useEffect(() => {
    setParsed(null);
    setRaw('');
    setJsonMode(false);
    load();
  }, [path]);
  const syncRaw = next => {
    setParsed(next);
    setRaw(JSON.stringify(next, null, 2));
  };
  const save = async () => {
    if (!CloudDocs.canWrite()) {
      notify('error', NEED_ADMIN);
      return;
    }
    setSaving(true);
    try {
      setSha(await CloudDocs.write(path, jsonMode ? JSON.parse(raw) : parsed, sha));
      notify('success', `${path} сохранён`);
    } catch (e) {
      notify('error', e.message);
    }
    setSaving(false);
  };

  // ── Операции для формата МАССИВ (workouts) ──────────────
  const arrUpdate = (i, field, val) => {
    const next = parsed.map((item, idx) => {
      if (idx !== i) return item;
      if (typeof item === 'string') return item;
      return {
        ...item,
        [field]: val
      };
    });
    syncRaw(next);
  };
  const arrAdd = () => syncRaw([...parsed, {
    id: uid(),
    title: '',
    file: '',
    category: '',
    description: ''
  }]);
  const arrRemove = i => syncRaw(parsed.filter((_, idx) => idx !== i));

  // Drag reorder (массив)
  const dragArrIdx = useRef(null);
  const [dragArrOver, setDragArrOver] = useState(null);
  const arrDragEnd = () => {
    if (dragArrIdx.current !== null && dragArrOver !== null && dragArrIdx.current !== dragArrOver) {
      const next = [...parsed];
      const [item] = next.splice(dragArrIdx.current, 1);
      next.splice(dragArrOver, 0, item);
      syncRaw(next);
    }
    dragArrIdx.current = null;
    setDragArrOver(null);
  };

  // ── Операции для формата КАТЕГОРИИ (games) ──────────────
  const catUpdateField = (ci, field, val) => {
    const cats = parsed.categories.map((c, i) => i === ci ? {
      ...c,
      [field]: val
    } : c);
    syncRaw({
      ...parsed,
      categories: cats
    });
  };
  const catAddGame = ci => {
    const cats = parsed.categories.map((c, i) => i === ci ? {
      ...c,
      games: [...(c.games || []), {
        id: uid(),
        name: '',
        icon: '',
        desc: '',
        file: ''
      }]
    } : c);
    syncRaw({
      ...parsed,
      categories: cats
    });
  };
  const catUpdateGame = (ci, gi, field, val) => {
    const cats = parsed.categories.map((c, i) => i !== ci ? c : {
      ...c,
      games: c.games.map((g, j) => j !== gi ? g : {
        ...g,
        [field]: val
      })
    });
    syncRaw({
      ...parsed,
      categories: cats
    });
  };
  const catRemoveGame = (ci, gi) => {
    const cats = parsed.categories.map((c, i) => i !== ci ? c : {
      ...c,
      games: c.games.filter((_, j) => j !== gi)
    });
    syncRaw({
      ...parsed,
      categories: cats
    });
  };
  const catAdd = () => syncRaw({
    ...parsed,
    categories: [...(parsed.categories || []), {
      id: uid(),
      label: '',
      games: []
    }]
  });
  const catRemove = ci => syncRaw({
    ...parsed,
    categories: parsed.categories.filter((_, i) => i !== ci)
  });

  // Drag reorder games внутри категории
  const dragGame = useRef(null);
  const [dragGameOver, setDragGameOver] = useState(null);
  const gameDragEnd = ci => {
    if (dragGame.current !== null && dragGameOver !== null && dragGame.current !== dragGameOver) {
      const games = [...parsed.categories[ci].games];
      const [item] = games.splice(dragGame.current, 1);
      games.splice(dragGameOver, 0, item);
      const cats = parsed.categories.map((c, i) => i === ci ? {
        ...c,
        games
      } : c);
      syncRaw({
        ...parsed,
        categories: cats
      });
    }
    dragGame.current = null;
    setDragGameOver(null);
  };

  // Drag reorder самих категорий
  const dragCat = useRef(null);
  const [dragCatOver, setDragCatOver] = useState(null);
  const catDragEnd = () => {
    if (dragCat.current !== null && dragCatOver !== null && dragCat.current !== dragCatOver) {
      const cats = [...parsed.categories];
      const [item] = cats.splice(dragCat.current, 1);
      cats.splice(dragCatOver, 0, item);
      syncRaw({
        ...parsed,
        categories: cats
      });
      // Сохраняем состояние раскрытия под новыми индексами
      setExpandedCat(prev => {
        const next = {};
        cats.forEach((_, ni) => {
          next[ni] = prev[ni] !== undefined ? prev[ni] : true;
        });
        return next;
      });
    }
    dragCat.current = null;
    setDragCatOver(null);
  };

  // ── FIELD LABEL ─────────────────────────────────────────
  const FL = ({
    label
  }) => /*#__PURE__*/$h("div", {
    style: {
      fontSize: 10,
      textTransform: 'uppercase',
      letterSpacing: '.5px',
      color: 'var(--text3)',
      fontWeight: 700,
      marginBottom: 4
    }
  }, label);

  // ── РЕНДЕР КАТЕГОРИАЛЬНОГО ФОРМАТА (games) ───────────────
  const renderCatFormat = () => {
    const cats = parsed.categories || [];
    return /*#__PURE__*/$h("div", {
      style: {
        flex: 1,
        overflowY: 'auto',
        padding: '12px 16px 24px'
      }
    }, cats.length === 0 && /*#__PURE__*/$h("div", {
      style: {
        textAlign: 'center',
        padding: '40px 0',
        color: 'var(--text3)'
      }
    }, /*#__PURE__*/$h("div", {
      style: {
        fontSize: 36,
        marginBottom: 8
      }
    }, "🎮"), /*#__PURE__*/$h("div", {
      style: {
        fontSize: 13
      }
    }, "Нет категорий. Нажмите «Добавить категорию»")), cats.map((cat, ci) => {
      const isOpen = expandedCat[ci] !== false;
      const isDraggingOver = dragCatOver === ci && dragCat.current !== null && dragCat.current !== ci;
      return /*#__PURE__*/$h("div", {
        key: ci,
        onDragOver: e => {
          e.preventDefault();
          setDragCatOver(ci);
        },
        onDrop: catDragEnd,
        style: {
          background: 'var(--bg2)',
          border: `1px solid ${isDraggingOver ? 'var(--accent)' : 'var(--border)'}`,
          borderRadius: 14,
          marginBottom: 12,
          overflow: 'hidden',
          opacity: dragCat.current === ci ? 0.45 : 1,
          transition: 'border-color .15s,opacity .15s'
        }
      }, /*#__PURE__*/$h("div", {
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '10px 14px',
          background: 'var(--bg3)',
          borderBottom: '1px solid var(--border)'
        }
      }, /*#__PURE__*/$h("div", {
        className: "drag-handle btn-icon",
        draggable: true,
        onDragStart: () => {
          dragCat.current = ci;
        },
        onDragEnd: catDragEnd,
        style: {
          cursor: 'grab',
          flexShrink: 0
        },
        title: "Перетащить категорию"
      }, /*#__PURE__*/$h(Ico, {
        name: "GripVertical",
        size: 16
      })), /*#__PURE__*/$h("button", {
        className: "btn-icon",
        style: {
          fontSize: 16,
          flexShrink: 0
        },
        onClick: () => setExpandedCat(p => ({
          ...p,
          [ci]: !isOpen
        }))
      }, isOpen ? '▾' : '▸'), /*#__PURE__*/$h("input", {
        className: "inp",
        style: {
          flex: 1,
          fontWeight: 700,
          fontSize: 14,
          padding: '6px 10px'
        },
        value: cat.label || '',
        onChange: e => catUpdateField(ci, 'label', e.target.value),
        placeholder: "🕹️ Название категории"
      }), /*#__PURE__*/$h("input", {
        className: "inp mono",
        style: {
          width: 90,
          fontSize: 11,
          padding: '6px 8px'
        },
        value: cat.id || '',
        onChange: e => catUpdateField(ci, 'id', e.target.value),
        placeholder: "id"
      }), /*#__PURE__*/$h("span", {
        style: {
          fontSize: 12,
          color: 'var(--text3)',
          flexShrink: 0
        }
      }, (cat.games || []).length, " игр"), /*#__PURE__*/$h("button", {
        className: "btn-icon",
        style: {
          color: 'var(--red)'
        },
        onClick: () => catRemove(ci)
      }, /*#__PURE__*/$h(Ico, {
        name: "Trash2",
        size: 15
      }))), isOpen && /*#__PURE__*/$h("div", {
        style: {
          padding: '10px 14px 14px'
        }
      }, (cat.games || []).map((game, gi) => /*#__PURE__*/$h("div", {
        key: gi,
        className: dragGameOver === gi && dragGame.current !== null ? 'is-dragging' : '',
        onDragOver: e => {
          e.preventDefault();
          setDragGameOver(gi);
        },
        onDrop: () => gameDragEnd(ci),
        style: {
          display: 'grid',
          gridTemplateColumns: '24px 44px 1fr 1fr 1fr 36px',
          gap: 6,
          alignItems: 'center',
          padding: '8px 10px',
          background: 'var(--bg3)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          marginBottom: 6
        }
      }, /*#__PURE__*/$h("div", {
        className: "drag-handle btn-icon",
        draggable: true,
        onDragStart: () => {
          dragGame.current = gi;
        },
        onDragEnd: () => gameDragEnd(ci)
      }, /*#__PURE__*/$h(Ico, {
        name: "GripVertical",
        size: 14
      })), /*#__PURE__*/$h("input", {
        className: "inp",
        style: {
          textAlign: 'center',
          fontSize: 20,
          padding: '4px',
          height: 38
        },
        value: game.icon || '',
        onChange: e => catUpdateGame(ci, gi, 'icon', e.target.value),
        placeholder: "🎮",
        title: "Иконка (эмодзи)"
      }), /*#__PURE__*/$h("input", {
        className: "inp",
        style: {
          fontSize: 13,
          padding: '6px 10px'
        },
        value: game.name || '',
        onChange: e => catUpdateGame(ci, gi, 'name', e.target.value),
        placeholder: "Название игры"
      }), /*#__PURE__*/$h("input", {
        className: "inp",
        style: {
          fontSize: 12,
          padding: '6px 10px',
          color: 'var(--text2)'
        },
        value: game.desc || '',
        onChange: e => catUpdateGame(ci, gi, 'desc', e.target.value),
        placeholder: "Короткое описание"
      }), /*#__PURE__*/$h("input", {
        className: "inp mono",
        style: {
          fontSize: 11,
          padding: '6px 8px'
        },
        value: game.file || '',
        onChange: e => catUpdateGame(ci, gi, 'file', e.target.value),
        placeholder: "game/index.html"
      }), /*#__PURE__*/$h("button", {
        className: "btn-icon",
        style: {
          color: 'var(--red)'
        },
        onClick: () => catRemoveGame(ci, gi)
      }, /*#__PURE__*/$h(Ico, {
        name: "X",
        size: 15
      })))), /*#__PURE__*/$h("button", {
        className: "btn btn-ghost btn-sm",
        style: {
          marginTop: 4,
          width: '100%',
          justifyContent: 'center'
        },
        onClick: () => catAddGame(ci)
      }, /*#__PURE__*/$h(Ico, {
        name: "Plus",
        size: 13
      }), "Добавить игру")));
    }));
  };

  // ── РЕНДЕР МАССИВА (workouts) ────────────────────────────
  const renderArrayFormat = () => {
    const arr = Array.isArray(parsed) ? parsed : [];
    return /*#__PURE__*/$h("div", {
      style: {
        flex: 1,
        overflowY: 'auto',
        padding: '8px 16px 24px'
      }
    }, arr.length === 0 && /*#__PURE__*/$h("div", {
      style: {
        textAlign: 'center',
        padding: '40px 0',
        color: 'var(--text3)'
      }
    }, /*#__PURE__*/$h("div", {
      style: {
        fontSize: 36,
        marginBottom: 8
      }
    }, "📋"), /*#__PURE__*/$h("div", {
      style: {
        fontSize: 13
      }
    }, "Список пуст. Нажмите «Добавить»")), arr.map((item, i) => {
      const isStr = typeof item === 'string';
      return /*#__PURE__*/$h("div", {
        key: i,
        className: dragArrOver === i ? 'is-dragging' : '',
        onDragOver: e => {
          e.preventDefault();
          setDragArrOver(i);
        },
        onDrop: arrDragEnd,
        style: {
          background: 'var(--bg2)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          marginBottom: 8,
          overflow: 'hidden'
        }
      }, /*#__PURE__*/$h("div", {
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 12px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg3)'
        }
      }, /*#__PURE__*/$h("div", {
        className: "drag-handle btn-icon",
        draggable: true,
        onDragStart: () => {
          dragArrIdx.current = i;
        },
        onDragEnd: arrDragEnd,
        style: {
          cursor: 'grab'
        }
      }, /*#__PURE__*/$h(Ico, {
        name: "GripVertical",
        size: 16
      })), /*#__PURE__*/$h("span", {
        style: {
          fontSize: 12,
          color: 'var(--text3)',
          fontWeight: 700,
          flex: 1
        }
      }, "#", i + 1, " ", isStr ? item : item.title || item.file || '—'), /*#__PURE__*/$h("button", {
        className: "btn-icon",
        style: {
          color: 'var(--red)'
        },
        onClick: () => arrRemove(i)
      }, /*#__PURE__*/$h(Ico, {
        name: "Trash2",
        size: 15
      }))), isStr ? /*#__PURE__*/$h("div", {
        style: {
          padding: '10px 12px'
        }
      }, /*#__PURE__*/$h("input", {
        className: "inp",
        value: item,
        onChange: e => {
          const n = [...arr];
          n[i] = e.target.value;
          syncRaw(n);
        },
        placeholder: "file.json"
      })) : /*#__PURE__*/$h("div", {
        style: {
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))',
          gap: 8,
          padding: 12
        }
      }, /*#__PURE__*/$h("div", null, /*#__PURE__*/$h(FL, {
        label: "ID"
      }), /*#__PURE__*/$h("input", {
        className: "inp mono",
        style: {
          fontSize: 11
        },
        value: item.id || '',
        onChange: e => arrUpdate(i, 'id', e.target.value),
        placeholder: "auto"
      })), /*#__PURE__*/$h("div", null, /*#__PURE__*/$h(FL, {
        label: "Название"
      }), /*#__PURE__*/$h("input", {
        className: "inp",
        value: item.title || item.name || '',
        onChange: e => arrUpdate(i, 'title', e.target.value),
        placeholder: "Название"
      })), /*#__PURE__*/$h("div", null, /*#__PURE__*/$h(FL, {
        label: "Файл"
      }), /*#__PURE__*/$h("input", {
        className: "inp mono",
        style: {
          fontSize: 11
        },
        value: item.file || item.filename || '',
        onChange: e => arrUpdate(i, 'file', e.target.value),
        placeholder: "file.json"
      })), /*#__PURE__*/$h("div", null, /*#__PURE__*/$h(FL, {
        label: "Категория"
      }), /*#__PURE__*/$h("input", {
        className: "inp",
        style: {
          fontSize: 12
        },
        value: item.category || '',
        onChange: e => arrUpdate(i, 'category', e.target.value),
        placeholder: "rehab / hiit / ..."
      })), /*#__PURE__*/$h("div", {
        style: {
          gridColumn: '1/-1'
        }
      }, /*#__PURE__*/$h(FL, {
        label: "Описание"
      }), /*#__PURE__*/$h("textarea", {
        className: "inp",
        style: {
          resize: 'vertical',
          minHeight: 52,
          fontSize: 12
        },
        value: item.description || '',
        onChange: e => arrUpdate(i, 'description', e.target.value),
        placeholder: "Описание..."
      }))));
    }));
  };

  // ── TOOLBAR ──────────────────────────────────────────────
  const toolbarAddBtn = () => {
    if (jsonMode) return null;
    if (isCatFormat) return /*#__PURE__*/$h("button", {
      className: "btn btn-ghost btn-sm",
      onClick: catAdd
    }, /*#__PURE__*/$h(Ico, {
      name: "Plus",
      size: 13
    }), "Категорию");
    if (isArrayFormat) return /*#__PURE__*/$h("button", {
      className: "btn btn-ghost btn-sm",
      onClick: arrAdd
    }, /*#__PURE__*/$h(Ico, {
      name: "Plus",
      size: 13
    }), "Добавить");
    return null;
  };

  // ── MAIN RENDER ──────────────────────────────────────────
  return /*#__PURE__*/$h("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      overflow: 'hidden'
    }
  }, /*#__PURE__*/$h("div", {
    style: {
      display: 'flex',
      gap: 8,
      alignItems: 'center',
      padding: '12px 16px',
      borderBottom: '1px solid var(--border)',
      flexShrink: 0,
      flexWrap: 'wrap'
    }
  }, /*#__PURE__*/$h("div", {
    className: "title-font",
    style: {
      fontSize: 13,
      fontWeight: 600,
      flex: 1,
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, path), /*#__PURE__*/$h("div", {
    style: {
      display: 'flex',
      gap: 6,
      alignItems: 'center',
      flexWrap: 'wrap',
      flexShrink: 0
    }
  }, /*#__PURE__*/$h("button", {
    className: "btn btn-ghost btn-sm",
    onClick: () => setJsonMode(!jsonMode)
  }, /*#__PURE__*/$h(Ico, {
    name: jsonMode ? 'Table' : 'Code2',
    size: 13
  }), jsonMode ? 'Таблица' : 'JSON'), /*#__PURE__*/$h("button", {
    className: "btn btn-ghost btn-sm",
    onClick: load,
    disabled: loading
  }, /*#__PURE__*/$h(Ico, {
    name: "RefreshCw",
    size: 13,
    cls: loading ? 'spin' : ''
  })), toolbarAddBtn(), /*#__PURE__*/$h("button", {
    className: "btn btn-primary btn-sm",
    onClick: save,
    disabled: saving || loading
  }, /*#__PURE__*/$h(Ico, {
    name: saving ? 'Loader2' : 'Save',
    size: 13,
    cls: saving ? 'spin' : ''
  }), saving ? 'Сохр...' : 'Сохранить'))), loading ? /*#__PURE__*/$h("div", {
    style: {
      flex: 1,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      color: 'var(--text3)',
      flexDirection: 'column',
      gap: 10
    }
  }, /*#__PURE__*/$h(Ico, {
    name: "Loader2",
    size: 32,
    cls: "spin"
  }), /*#__PURE__*/$h("span", {
    style: {
      fontSize: 13
    }
  }, "Загрузка ", path, "...")) : jsonMode ? /*#__PURE__*/$h("div", {
    style: {
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      padding: 16
    }
  }, parseErr && /*#__PURE__*/$h("div", {
    style: {
      background: 'rgba(248,113,113,.1)',
      border: '1px solid rgba(248,113,113,.2)',
      borderRadius: 8,
      padding: '8px 12px',
      fontSize: 12,
      color: 'var(--red)',
      marginBottom: 8,
      flexShrink: 0
    }
  }, parseErr), /*#__PURE__*/$h("div", {
    className: "json-container",
    style: {
      border: '1.5px solid var(--accent)',
      flex: 1
    }
  }, /*#__PURE__*/$h("textarea", {
    className: "json-ta",
    spellCheck: "false",
    value: raw,
    onChange: e => {
      setRaw(e.target.value);
      try {
        setParsed(JSON.parse(e.target.value));
        setParseErr(null);
      } catch (ex) {
        setParseErr(ex.message);
      }
    },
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
      __html: hlJson(raw)
    }
  })))) : parsed === null ? null : isCatFormat ? renderCatFormat() : isArrayFormat ? renderArrayFormat() : /*#__PURE__*/$h("div", {
    style: {
      flex: 1,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'column',
      gap: 8,
      color: 'var(--text3)'
    }
  }, /*#__PURE__*/$h("div", {
    style: {
      fontSize: 36
    }
  }, "⚠️"), /*#__PURE__*/$h("div", {
    style: {
      fontSize: 13
    }
  }, "Неизвестный формат. Используйте вкладку JSON для редактирования.")));
};
