// Tabla Periodica interactiva (coordenadas de mundo centradas en 0,0).
// Paleta Catppuccin Mocha. Hover resalta celda y muestra nombre+numero+categoria.
SW.register('Tabla Periodica', function () {

  // --- Categorias y colores (Catppuccin Mocha) ---
  var CAT_COLOR = {
    'metal-alcalino':      '#f38ba8', // red
    'alcalinoterreo':      '#fab387', // peach
    'metal-transicion':    '#89b4fa', // blue
    'metal-post-transicion':'#a6e3a1', // green
    'metaloide':           '#a6adc8', // subtext1
    'no-metal':            '#cba6f7', // mauve
    'halogeno':            '#89dceb', // sky
    'gas-noble':           '#f5c2e7', // pink
    'lantanido':           '#f9e2af', // yellow
    'actinido':            '#eba0ac', // maroon
    'desconocido':         '#585b70', // surface2
  };

  // Texto oscuro o claro segun el fondo de la celda
  var CAT_DARK_TEXT = {
    'metal-alcalino': true,
    'alcalinoterreo': true,
    'metal-transicion': false,
    'metal-post-transicion': true,
    'metaloide': true,
    'no-metal': true,
    'halogeno': true,
    'gas-noble': true,
    'lantanido': true,
    'actinido': true,
    'desconocido': false,
  };

  // --- Datos de los 118 elementos: [Z, simbolo, nombre, fila (1-10), col (1-18), categoria] ---
  // filas 1-7 = tabla principal; fila 9 = lantanidos; fila 10 = actinidos
  var ELEMENTS = [
    [1,  'H',  'Hidrogeno',          1,  1,  'no-metal'],
    [2,  'He', 'Helio',              1,  18, 'gas-noble'],
    [3,  'Li', 'Litio',              2,  1,  'metal-alcalino'],
    [4,  'Be', 'Berilio',            2,  2,  'alcalinoterreo'],
    [5,  'B',  'Boro',               2,  13, 'metaloide'],
    [6,  'C',  'Carbono',            2,  14, 'no-metal'],
    [7,  'N',  'Nitrogeno',          2,  15, 'no-metal'],
    [8,  'O',  'Oxigeno',            2,  16, 'no-metal'],
    [9,  'F',  'Fluor',              2,  17, 'halogeno'],
    [10, 'Ne', 'Neon',               2,  18, 'gas-noble'],
    [11, 'Na', 'Sodio',              3,  1,  'metal-alcalino'],
    [12, 'Mg', 'Magnesio',           3,  2,  'alcalinoterreo'],
    [13, 'Al', 'Aluminio',           3,  13, 'metal-post-transicion'],
    [14, 'Si', 'Silicio',            3,  14, 'metaloide'],
    [15, 'P',  'Fosforo',            3,  15, 'no-metal'],
    [16, 'S',  'Azufre',             3,  16, 'no-metal'],
    [17, 'Cl', 'Cloro',              3,  17, 'halogeno'],
    [18, 'Ar', 'Argon',              3,  18, 'gas-noble'],
    [19, 'K',  'Potasio',            4,  1,  'metal-alcalino'],
    [20, 'Ca', 'Calcio',             4,  2,  'alcalinoterreo'],
    [21, 'Sc', 'Escandio',           4,  3,  'metal-transicion'],
    [22, 'Ti', 'Titanio',            4,  4,  'metal-transicion'],
    [23, 'V',  'Vanadio',            4,  5,  'metal-transicion'],
    [24, 'Cr', 'Cromo',              4,  6,  'metal-transicion'],
    [25, 'Mn', 'Manganeso',          4,  7,  'metal-transicion'],
    [26, 'Fe', 'Hierro',             4,  8,  'metal-transicion'],
    [27, 'Co', 'Cobalto',            4,  9,  'metal-transicion'],
    [28, 'Ni', 'Niquel',             4,  10, 'metal-transicion'],
    [29, 'Cu', 'Cobre',              4,  11, 'metal-transicion'],
    [30, 'Zn', 'Zinc',               4,  12, 'metal-transicion'],
    [31, 'Ga', 'Galio',              4,  13, 'metal-post-transicion'],
    [32, 'Ge', 'Germanio',           4,  14, 'metaloide'],
    [33, 'As', 'Arsenico',           4,  15, 'metaloide'],
    [34, 'Se', 'Selenio',            4,  16, 'no-metal'],
    [35, 'Br', 'Bromo',              4,  17, 'halogeno'],
    [36, 'Kr', 'Kripton',            4,  18, 'gas-noble'],
    [37, 'Rb', 'Rubidio',            5,  1,  'metal-alcalino'],
    [38, 'Sr', 'Estroncio',          5,  2,  'alcalinoterreo'],
    [39, 'Y',  'Ytrio',              5,  3,  'metal-transicion'],
    [40, 'Zr', 'Zirconio',           5,  4,  'metal-transicion'],
    [41, 'Nb', 'Niobio',             5,  5,  'metal-transicion'],
    [42, 'Mo', 'Molibdeno',          5,  6,  'metal-transicion'],
    [43, 'Tc', 'Tecnecio',           5,  7,  'metal-transicion'],
    [44, 'Ru', 'Rutenio',            5,  8,  'metal-transicion'],
    [45, 'Rh', 'Rodio',              5,  9,  'metal-transicion'],
    [46, 'Pd', 'Paladio',            5,  10, 'metal-transicion'],
    [47, 'Ag', 'Plata',              5,  11, 'metal-transicion'],
    [48, 'Cd', 'Cadmio',             5,  12, 'metal-transicion'],
    [49, 'In', 'Indio',              5,  13, 'metal-post-transicion'],
    [50, 'Sn', 'Estano',             5,  14, 'metal-post-transicion'],
    [51, 'Sb', 'Antimonio',          5,  15, 'metaloide'],
    [52, 'Te', 'Teluro',             5,  16, 'metaloide'],
    [53, 'I',  'Yodo',               5,  17, 'halogeno'],
    [54, 'Xe', 'Xenon',              5,  18, 'gas-noble'],
    [55, 'Cs', 'Cesio',              6,  1,  'metal-alcalino'],
    [56, 'Ba', 'Bario',              6,  2,  'alcalinoterreo'],
    [57, 'La', 'Lantano',            9,  3,  'lantanido'],
    [58, 'Ce', 'Cerio',              9,  4,  'lantanido'],
    [59, 'Pr', 'Praseodimio',        9,  5,  'lantanido'],
    [60, 'Nd', 'Neodimio',           9,  6,  'lantanido'],
    [61, 'Pm', 'Prometio',           9,  7,  'lantanido'],
    [62, 'Sm', 'Samario',            9,  8,  'lantanido'],
    [63, 'Eu', 'Europio',            9,  9,  'lantanido'],
    [64, 'Gd', 'Gadolinio',          9,  10, 'lantanido'],
    [65, 'Tb', 'Terbio',             9,  11, 'lantanido'],
    [66, 'Dy', 'Disprosio',          9,  12, 'lantanido'],
    [67, 'Ho', 'Holmio',             9,  13, 'lantanido'],
    [68, 'Er', 'Erbio',              9,  14, 'lantanido'],
    [69, 'Tm', 'Tulio',              9,  15, 'lantanido'],
    [70, 'Yb', 'Yterbio',            9,  16, 'lantanido'],
    [71, 'Lu', 'Lutecio',            9,  17, 'lantanido'],
    [72, 'Hf', 'Hafnio',             6,  4,  'metal-transicion'],
    [73, 'Ta', 'Tantalo',            6,  5,  'metal-transicion'],
    [74, 'W',  'Wolframio',          6,  6,  'metal-transicion'],
    [75, 'Re', 'Renio',              6,  7,  'metal-transicion'],
    [76, 'Os', 'Osmio',              6,  8,  'metal-transicion'],
    [77, 'Ir', 'Iridio',             6,  9,  'metal-transicion'],
    [78, 'Pt', 'Platino',            6,  10, 'metal-transicion'],
    [79, 'Au', 'Oro',                6,  11, 'metal-transicion'],
    [80, 'Hg', 'Mercurio',           6,  12, 'metal-transicion'],
    [81, 'Tl', 'Talio',              6,  13, 'metal-post-transicion'],
    [82, 'Pb', 'Plomo',              6,  14, 'metal-post-transicion'],
    [83, 'Bi', 'Bismuto',            6,  15, 'metal-post-transicion'],
    [84, 'Po', 'Polonio',            6,  16, 'metaloide'],
    [85, 'At', 'Astato',             6,  17, 'halogeno'],
    [86, 'Rn', 'Radon',              6,  18, 'gas-noble'],
    [87, 'Fr', 'Francio',            7,  1,  'metal-alcalino'],
    [88, 'Ra', 'Radio',              7,  2,  'alcalinoterreo'],
    [89, 'Ac', 'Actinio',            10, 3,  'actinido'],
    [90, 'Th', 'Torio',              10, 4,  'actinido'],
    [91, 'Pa', 'Protactinio',        10, 5,  'actinido'],
    [92, 'U',  'Uranio',             10, 6,  'actinido'],
    [93, 'Np', 'Neptunio',           10, 7,  'actinido'],
    [94, 'Pu', 'Plutonio',           10, 8,  'actinido'],
    [95, 'Am', 'Americio',           10, 9,  'actinido'],
    [96, 'Cm', 'Curio',              10, 10, 'actinido'],
    [97, 'Bk', 'Berkelio',           10, 11, 'actinido'],
    [98, 'Cf', 'Californio',         10, 12, 'actinido'],
    [99, 'Es', 'Einstenio',          10, 13, 'actinido'],
    [100,'Fm', 'Fermio',             10, 14, 'actinido'],
    [101,'Md', 'Mendelevio',         10, 15, 'actinido'],
    [102,'No', 'Nobelio',            10, 16, 'actinido'],
    [103,'Lr', 'Laurencio',          10, 17, 'actinido'],
    [104,'Rf', 'Rutherfordio',        7,  4,  'metal-transicion'],
    [105,'Db', 'Dubnio',              7,  5,  'metal-transicion'],
    [106,'Sg', 'Seaborgio',           7,  6,  'metal-transicion'],
    [107,'Bh', 'Bohrio',              7,  7,  'metal-transicion'],
    [108,'Hs', 'Hassio',              7,  8,  'metal-transicion'],
    [109,'Mt', 'Meitnerio',           7,  9,  'desconocido'],
    [110,'Ds', 'Darmstadtio',         7,  10, 'desconocido'],
    [111,'Rg', 'Roentgenio',          7,  11, 'desconocido'],
    [112,'Cn', 'Copernicio',          7,  12, 'metal-post-transicion'],
    [113,'Nh', 'Nihonio',             7,  13, 'desconocido'],
    [114,'Fl', 'Flerovio',            7,  14, 'desconocido'],
    [115,'Mc', 'Moscovio',            7,  15, 'desconocido'],
    [116,'Lv', 'Livermorio',          7,  16, 'desconocido'],
    [117,'Ts', 'Teneso',              7,  17, 'desconocido'],
    [118,'Og', 'Oganesson',           7,  18, 'gas-noble'],
    // Fila 6 col 3: marcador de lantanidos (La-Lu), fila 7 col 3: marcador de actinidos (Ac-Lr)
    // Se representan con La y Ac directamente en sus filas de expansion (filas 9 y 10)
    // y con celdas especiales '*' en la tabla principal
  ];

  // --- Geometria de la tabla ---
  // 18 columnas, 10 "filas logicas" (1-7 normal + hueco + 9 lantanidos + 10 actinidos)
  // Representamos 10 filas visuales; las filas 9 y 10 tienen un desplazamiento extra en Y.
  // Fila logica 8 se usa como separador vacio entre tabla principal y bloque f.

  var COLS = 18;
  var ROWS_MAIN = 7;     // filas 1-7
  var ROWS_F    = 2;     // filas 9-10 (lantanidos + actinidos)
  var GAP_ROWS  = 0.6;   // hueco visual entre tabla principal y bloque f (en unidades de celda)

  // Ancho total de la tabla = COLS celdas + (COLS-1)*gap
  // Queremos que quepa en ~2*SW.WORLD
  var CELL_GAP  = 0.08;  // fraccion del cell size que es separacion
  // total_ancho = COLS * S + (COLS-1)*S*CELL_GAP  = S*(COLS + (COLS-1)*CELL_GAP)
  // 2*SW.WORLD = S*(18 + 17*0.08)
  var S = (2 * SW.WORLD) / (COLS + (COLS - 1) * CELL_GAP);
  var GAP = S * CELL_GAP;

  // Total de filas visuales: 7 + GAP_ROWS + 2
  var TOTAL_ROWS = ROWS_MAIN + GAP_ROWS + ROWS_F;
  var TOTAL_COLS = COLS;
  var tableW = COLS * S + (COLS - 1) * GAP;
  var tableH = TOTAL_ROWS * S + (TOTAL_ROWS - 1) * GAP;

  // Esquina superior-izquierda para centrar en (0,0)
  var originX = -tableW / 2;
  var originY = -tableH / 2;

  // Convierte (fila logica, col) a coordenadas de mundo del centro de la celda
  // fila logica: 1-7 normal, 9 lantanidos, 10 actinidos
  function cellCenter(rowLogic, col) {
    var rowVisual;
    if (rowLogic <= 7) {
      rowVisual = rowLogic - 1; // 0-indexed
    } else {
      // 9 -> fila visual 7 + GAP_ROWS = 7.6; 10 -> 8.6
      rowVisual = ROWS_MAIN + GAP_ROWS + (rowLogic - 9);
    }
    var cx = originX + (col - 1) * (S + GAP) + S / 2;
    var cy = originY + rowVisual * (S + GAP) + S / 2;
    return { x: cx, y: cy };
  }

  // Construimos lista de objetos celda
  var cells = [];
  for (var i = 0; i < ELEMENTS.length; i++) {
    var e = ELEMENTS[i];
    var z = e[0], sym = e[1], name = e[2], row = e[3], col = e[4], cat = e[5];
    var c = cellCenter(row, col);
    cells.push({ z: z, sym: sym, name: name, cat: cat, cx: c.x, cy: c.y });
  }

  // Celdas marcadoras '*' para La-Lu y Ac-Lr en tabla principal (col 3, filas 6 y 7)
  var markerLa = { z: null, sym: 'La-Lu', name: 'Lantanidos', cat: 'lantanido', cx: cellCenter(6, 3).x, cy: cellCenter(6, 3).y };
  var markerAc = { z: null, sym: 'Ac-Lr', name: 'Actinidos',  cat: 'actinido',  cx: cellCenter(7, 3).x, cy: cellCenter(7, 3).y };
  cells.push(markerLa, markerAc);

  // Animacion sutil: pulso de brillo en el elemento hover
  var pulse = 0;

  return {
    update: function (dt, speed) {
      pulse += dt * 3;
    },

    draw: function (ctx) {
      // --- Fondo tabla ---
      ctx.fillStyle = 'rgba(17,17,27,0.55)';
      ctx.beginPath();
      var pad = S * 0.4;
      roundRect(ctx, originX - pad, originY - pad, tableW + 2 * pad, tableH + 2 * pad, S * 0.3);
      ctx.fill();

      // --- Detectar hover ---
      var hovered = null;
      if (SW.mouse.x >= 0) {
        var mx = SW.worldMouse.x, my = SW.worldMouse.y;
        var half = S / 2;
        for (var i = 0; i < cells.length; i++) {
          var cell = cells[i];
          if (mx >= cell.cx - half && mx <= cell.cx + half &&
              my >= cell.cy - half && my <= cell.cy + half) {
            hovered = cell;
            break;
          }
        }
      }

      // --- Dibujar celdas ---
      for (var i = 0; i < cells.length; i++) {
        var cell = cells[i];
        var color = CAT_COLOR[cell.cat] || CAT_COLOR['desconocido'];
        var isHov = (cell === hovered);
        var r = S * 0.12;
        var x0 = cell.cx - S / 2, y0 = cell.cy - S / 2;

        // Sombra sutil
        ctx.shadowColor = 'rgba(0,0,0,0.4)';
        ctx.shadowBlur = isHov ? S * 0.4 : S * 0.15;

        // Relleno
        ctx.fillStyle = color;
        ctx.globalAlpha = isHov ? 1.0 : 0.88;
        ctx.beginPath();
        roundRect(ctx, x0, y0, S, S, r);
        ctx.fill();
        ctx.globalAlpha = 1.0;
        ctx.shadowBlur = 0;

        // Borde hover brillante
        if (isHov) {
          var glow = 0.7 + 0.3 * Math.sin(pulse);
          ctx.strokeStyle = '#cdd6f4';
          ctx.lineWidth = S * 0.06;
          ctx.globalAlpha = glow;
          ctx.beginPath();
          roundRect(ctx, x0 + S * 0.03, y0 + S * 0.03, S - S * 0.06, S - S * 0.06, r);
          ctx.stroke();
          ctx.globalAlpha = 1.0;
        }

        // Texto: color segun contraste
        var darkText = CAT_DARK_TEXT[cell.cat];
        var textColor = darkText ? '#11111b' : '#cdd6f4';

        // Simbolo grande centrado
        ctx.fillStyle = textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        var symSize = cell.sym.length > 2 ? S * 0.18 : S * 0.30;
        ctx.font = 'bold ' + symSize + 'px monospace';
        ctx.fillText(cell.sym, cell.cx, cell.cy + S * 0.04);

        // Numero atomico pequeno arriba-izquierda
        if (cell.z !== null) {
          ctx.font = (S * 0.16) + 'px monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(cell.z, x0 + S * 0.08, y0 + S * 0.07);
        }
      }

      // --- Panel de informacion del elemento hover ---
      if (hovered) {
        drawInfoPanel(ctx, hovered);
      }

      // --- Leyenda de categorias (esquina inferior derecha) ---
      drawLegend(ctx);
    }
  };

  // Dibuja el panel de informacion en la zona superior de la pantalla (arriba del todo de la tabla)
  function drawInfoPanel(ctx, cell) {
    var panelW = SW.WORLD * 0.9;
    var panelH = SW.WORLD * 0.18;
    var px = -panelW / 2;
    var py = originY - panelH - S * 0.5;

    // Fondo del panel
    ctx.fillStyle = 'rgba(24,24,37,0.92)';
    ctx.strokeStyle = CAT_COLOR[cell.cat] || '#cdd6f4';
    ctx.lineWidth = S * 0.04;
    ctx.shadowColor = CAT_COLOR[cell.cat] || '#cdd6f4';
    ctx.shadowBlur = S * 0.3;
    ctx.beginPath();
    roundRect(ctx, px, py, panelW, panelH, S * 0.15);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Nombre grande
    ctx.fillStyle = '#cdd6f4';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + (panelH * 0.38) + 'px sans-serif';
    ctx.fillText(cell.name, 0, py + panelH * 0.32);

    // Numero y categoria
    var subText = (cell.z !== null ? 'Z = ' + cell.z + '   ' : '') + catLabel(cell.cat);
    ctx.font = (panelH * 0.22) + 'px sans-serif';
    ctx.fillStyle = CAT_COLOR[cell.cat] || '#a6adc8';
    ctx.fillText(subText, 0, py + panelH * 0.68);
  }

  // Etiqueta legible de la categoria
  function catLabel(cat) {
    var labels = {
      'metal-alcalino':       'Metal alcalino',
      'alcalinoterreo':       'Metal alcalinoterreo',
      'metal-transicion':     'Metal de transicion',
      'metal-post-transicion':'Metal post-transicion',
      'metaloide':            'Metaloide',
      'no-metal':             'No metal',
      'halogeno':             'Halogeno',
      'gas-noble':            'Gas noble',
      'lantanido':            'Lantanido',
      'actinido':             'Actinido',
      'desconocido':          'Propiedades desconocidas',
    };
    return labels[cat] || cat;
  }

  // Leyenda compacta en la esquina superior derecha dentro de la tabla
  function drawLegend(ctx) {
    var cats = Object.keys(CAT_COLOR);
    var lx = originX + tableW + S * 0.1;  // a la derecha de la tabla
    var ly = originY;
    var lh = S * 0.55;
    var lw = S * 2.6;

    ctx.fillStyle = 'rgba(17,17,27,0.7)';
    ctx.beginPath();
    roundRect(ctx, lx, ly, lw, cats.length * lh + S * 0.2, S * 0.1);
    ctx.fill();

    for (var i = 0; i < cats.length; i++) {
      var cat = cats[i];
      var y = ly + S * 0.1 + i * lh;
      // Cuadradito de color
      ctx.fillStyle = CAT_COLOR[cat];
      ctx.beginPath();
      roundRect(ctx, lx + S * 0.1, y + lh * 0.15, lh * 0.55, lh * 0.55, lh * 0.1);
      ctx.fill();
      // Etiqueta
      ctx.fillStyle = '#cdd6f4';
      ctx.font = (lh * 0.38) + 'px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(catLabel(cat), lx + lh * 0.8, y + lh * 0.5);
    }
  }

  // Utilidad: traza un rectangulo redondeado en el path actual
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
});
