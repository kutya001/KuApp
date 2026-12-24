'use strict';
// ═══ FORMAT CONVERTERS ═══════════════════════════════════
const toGH = prog => {
  const protocol = [],
    details = {};
  (prog.exercises || []).forEach((ex, i) => {
    const name = ex.name || `Блок ${i + 1}`;
    details[name] = {
      goal: ex.details?.goal || '-',
      start: ex.details?.start || '-',
      move: ex.details?.move || '-'
    };
    (ex.steps || []).forEach(s => protocol.push({
      ex: name,
      phase: s.phase || '',
      type: s.type || 'work',
      time: Number(s.time) || 0,
      voiceTxt: s.voiceTxt || '',
      toneType: s.toneType || s.type || 'work',
      stepDesc: s.stepDesc || name
    }));
  });
  const mins = Math.ceil(protocol.reduce((a, s) => a + (s.time || 0), 0) / 60);
  return {
    programs: [{
      id: prog.filename.replace('.json', ''),
      name: prog.title,
      description: prog.description,
      estimatedTime: `${mins} минут`,
      exercisesDetails: details,
      protocol
    }]
  };
};
const fromGH = full => {
  let exercises = [],
    title = 'Без названия',
    description = '';
  if (full.programs?.[0]) {
    const src = full.programs[0];
    title = src.name || title;
    description = src.description || description;
    const det = src.exercisesDetails || {};
    if (src.protocol?.length) {
      let cur = null;
      src.protocol.forEach(s => {
        if (!cur || cur.name !== s.ex) {
          cur = {
            id: uid(),
            name: s.ex || 'Блок',
            details: det[s.ex] || {
              goal: '',
              start: '',
              move: ''
            },
            steps: []
          };
          exercises.push(cur);
        }
        cur.steps.push({
          id: uid(),
          type: s.type || 'work',
          phase: s.phase || '',
          time: s.time || 0,
          voiceTxt: s.voiceTxt || '',
          toneType: s.toneType || s.type,
          stepDesc: s.stepDesc || ''
        });
      });
    }
  }
  return {
    title,
    description,
    exercises
  };
};
