'use strict';
// === СТАНДАРТЫ РУССКОГО БИЛЬЯРДА (мм, кг, с) ===
const TABLE_W = 3550, TABLE_H = 1775;      // игровое поле между носами резины (стол 12 футов)
const CUSHION_W = 48, RAIL_W = 180;        // ширина резины и всего борта (резина + дерево)
const R = 34;                              // радиус шара (диаметр 68 мм)
const BALL_M = 0.285;                      // масса шара, кг
const INV_I = 1 / (0.4 * BALL_M * R * R);  // 1 / момент инерции сплошного шара
const CORNER_OP = 73, MIDDLE_OP = 83;      // створ луз между губками (стандарт: 72–73 и 82–83 мм)
const NOSE_R = 7;                          // скругление губок и носа резины
const HOLE_R = 40;                         // провал лузы: центр шара внутри — шар упал
const GRAV = 9810;                         // мм/с²
const MU_SLIDE = 0.2;                      // трение скольжения шара по сукну
const MU_ROLL = 0.011;                     // сопротивление качению
const SPIN_DECEL = 22;                     // торможение вращения вокруг вертикали, рад/с²
const E_BALL = 0.95, MU_BALL = 0.06;       // шар–шар: восстановление и трение в контакте
const MU_CUSHION = 0.17;                   // трение шара о резину
const CUSH_S = (0.64 * 2 * R - R) / R;     // синус угла точки удара о нос резины (выше центра)
const CUSH_C = Math.sqrt(1 - CUSH_S * CUSH_S);
const SUBSTEP = 1 / 1200;                  // шаг физики, с
const V_MAX = 8500, V_MIN = 150;           // скорость битка при полной и минимальной силе, мм/с
const HOUSE_X = TABLE_W * 0.25, BACK_SPOT_X = TABLE_W * 0.75;   // линия дома; задняя отметка (и задняя линия)
const CENTER_X = TABLE_W / 2;              // средняя (центральная) линия стола
const FULL_W = TABLE_W + RAIL_W * 2, FULL_H = TABLE_H + RAIL_W * 2;
const LAMPS = [0.2, 0.5, 0.8].map(f => ({ x: TABLE_W * f, y: TABLE_H / 2 }));   // три лампы над столом
const LAMP_H = 1000;                       // высота ламп над сукном, мм

const canvas = $('billiardCanvas'), gameScreen = $('screen-game');
const ctx = canvas.getContext('2d', { alpha: false });
let scale = 1;              // CSS px на 1 мм (для перевода касаний)
let vertical = false;       // стол повёрнут вертикально (портретный экран)
let dpr = 1;

let balls = [], walls = [], pockets = [], falling = [];
let ballsVersion = 0;       // меняется, когда шары встали по-новому (кэш прицела)

let gameState = {
  kind: 'free',                         // вид пирамиды этой партии: 'free' | 'moscow'
  currentPlayer: 1,                     // чей сейчас ход — бить, ставить биток или выбирать
  score1: 0, score2: 0,
  pocketed1: [], pocketed2: [],         // полки: '7' — забит, 'Б' — жёлтый, 'Ш7' — штрафной, 'С7' — снят за свояк
  selectedBall: null,
  aimAngle: 0, aimPower: 0,             // aimPower — доля полной силы 0…1
  ballsMoving: false, hitOccurred: false,
  spin: new Vec2(0, 0),                 // точка удара: x — вправо, y — вниз (оттяжка), в долях от 0.5R
  elev: 0,                              // наклон кия к сукну, рад (0…75°)
  // фаза: 'place' — биток с руки, 'aim' — удар, 'pick' — снять шар себе на полку, 'choose' — выбор после фола, 'over'
  phase: 'place',
  hand: null,                           // биток в руке: { zone: 'house'|'temp'|'table', brk: разбой, rule: 'outside'|null }
  breakShot: false,                     // следующий удар — разбой
  pick: null,                           // { why: 'pen' (штрафной) | 'svk' (за свояк), brk: после разбоя }
  choice: null,                         // { opts: ['shoot','pass','rerack','rerack_pass'], brk }
  offender: 0,                          // кто нарушил (для выбора «передать удар»)
  breaker: 1,                           // кто разбивал в этой партии (в следующей — соперник)
  cueOff: false,                        // московская: биток в лузе — следующий удар с руки из дома
  verdict: null,                        // итог последнего удара (для сообщений и сети)
  shotSeq: 0, seq: 0, hist: [],         // счётчик ударов; журнал решений (для соперника по сети)
  stroke: null                          // анимация кия: замах → удар → проводка
};
