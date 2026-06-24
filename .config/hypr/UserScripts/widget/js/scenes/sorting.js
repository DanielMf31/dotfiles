SW.register('Ordenacion', function () {

  // Nombres de los algoritmos disponibles
  var ALGO_NAMES = ['Bubble', 'Insertion', 'Selection', 'Quick'];

  var params = {
    barras:    60,   // numero de barras (10-120)
    algoritmo: 1     // 1=Bubble 2=Insertion 3=Selection 4=Quick
  };

  // --- Estado del visualizador ---
  var arr        = [];    // valores normalizados [0,1]
  var n          = 0;
  var gen        = null;  // generador del algoritmo activo
  var done       = false;
  var doneTimer  = 0;     // tiempo de espera tras terminar
  var highlight  = {};    // { idx: 'color', ... }

  // Colores Catppuccin
  var C_BAR    = '#89b4fa';   // azul  -- barra normal
  var C_CMP    = '#f9e2af';   // amarillo -- comparando
  var C_SWAP   = '#f38ba8';   // rosa  -- intercambiando
  var C_PIVOT  = '#cba6f7';   // morado -- pivot (quicksort)
  var C_DONE   = '#a6e3a1';   // verde -- ordenado

  // --- Inicializacion / barajado ---
  function init() {
    n   = params.barras;
    arr = [];
    for (var i = 0; i < n; i++) {
      arr.push((i + 1) / n);  // valores uniformes
    }
    // Fisher-Yates shuffle
    for (var j = n - 1; j > 0; j--) {
      var k = Math.floor(SW.rand(0, j + 1));
      var tmp = arr[j]; arr[j] = arr[k]; arr[k] = tmp;
    }
    highlight  = {};
    done       = false;
    doneTimer  = 0;
    gen        = makeGenerator();
  }

  // --- Generadores de algoritmos ---

  function* bubbleSort() {
    for (var i = 0; i < n - 1; i++) {
      for (var j = 0; j < n - 1 - i; j++) {
        highlight = {};
        highlight[j]   = C_CMP;
        highlight[j+1] = C_CMP;
        yield;
        if (arr[j] > arr[j+1]) {
          highlight[j]   = C_SWAP;
          highlight[j+1] = C_SWAP;
          yield;
          var t = arr[j]; arr[j] = arr[j+1]; arr[j+1] = t;
        }
      }
    }
  }

  function* insertionSort() {
    for (var i = 1; i < n; i++) {
      var key = arr[i];
      var j   = i - 1;
      highlight = {};
      highlight[i] = C_CMP;
      yield;
      while (j >= 0 && arr[j] > key) {
        highlight = {};
        highlight[j]   = C_SWAP;
        highlight[j+1] = C_SWAP;
        arr[j+1] = arr[j];
        yield;
        j--;
      }
      arr[j+1] = key;
    }
  }

  function* selectionSort() {
    for (var i = 0; i < n - 1; i++) {
      var minIdx = i;
      highlight = {};
      highlight[i] = C_PIVOT;
      for (var j = i + 1; j < n; j++) {
        highlight[j] = C_CMP;
        yield;
        delete highlight[j];
        if (arr[j] < arr[minIdx]) {
          if (minIdx !== i) delete highlight[minIdx];
          minIdx = j;
          highlight[minIdx] = C_PIVOT;
        }
      }
      if (minIdx !== i) {
        highlight[i]      = C_SWAP;
        highlight[minIdx] = C_SWAP;
        yield;
        var t = arr[i]; arr[i] = arr[minIdx]; arr[minIdx] = t;
      }
    }
  }

  // Quicksort iterativo con stack para evitar recursion
  function* quickSort() {
    var stack = [[0, n - 1]];
    while (stack.length > 0) {
      var range  = stack.pop();
      var lo     = range[0];
      var hi     = range[1];
      if (lo >= hi) continue;

      // Particion Lomuto
      var pivotVal = arr[hi];
      highlight = {};
      highlight[hi] = C_PIVOT;
      yield;

      var p = lo;
      for (var i = lo; i < hi; i++) {
        highlight[i] = C_CMP;
        yield;
        delete highlight[i];
        if (arr[i] <= pivotVal) {
          if (p !== i) {
            highlight[p] = C_SWAP;
            highlight[i] = C_SWAP;
            yield;
            var t = arr[p]; arr[p] = arr[i]; arr[i] = t;
            delete highlight[p];
            delete highlight[i];
          }
          p++;
        }
      }
      // Colocar pivot
      highlight[p]  = C_SWAP;
      highlight[hi] = C_SWAP;
      yield;
      var t = arr[p]; arr[p] = arr[hi]; arr[hi] = t;
      highlight = {};

      stack.push([lo,  p - 1]);
      stack.push([p + 1, hi]);
    }
  }

  function makeGenerator() {
    var a = params.algoritmo;
    if (a === 2) return insertionSort();
    if (a === 3) return selectionSort();
    if (a === 4) return quickSort();
    return bubbleSort();
  }

  // Cuantos pasos dar por frame segun numero de barras
  function stepsPerFrame(speed) {
    // A mas barras, mas pasos para que se vea fluido
    var base = Math.max(1, Math.floor(n / 30));
    return Math.max(1, Math.round(base * speed));
  }

  init();

  // --- Almacena el ultimo algo/barras para detectar cambios ---
  var lastAlgo   = params.algoritmo;
  var lastBarras = params.barras;

  return {
    controls: [
      { id: 'barras',    label: 'Barras',     min: 10,  max: 120, step: 1, value: 60 },
      { id: 'algoritmo', label: 'Algoritmo',  min: 1,   max: 4,   step: 1, value: 1  }
    ],
    params,

    update: function (dt, speed) {
      // Detectar cambio de parametros -> reiniciar
      if (params.algoritmo !== lastAlgo || params.barras !== lastBarras) {
        lastAlgo   = params.algoritmo;
        lastBarras = params.barras;
        init();
        return;
      }

      if (done) {
        // Esperar antes de barajar de nuevo
        doneTimer += dt * speed;
        if (doneTimer > 1.8) {
          init();
        }
        return;
      }

      if (!gen) return;

      var steps = stepsPerFrame(speed);
      for (var s = 0; s < steps; s++) {
        var res = gen.next();
        if (res.done) {
          highlight  = {};
          done       = true;
          doneTimer  = 0;
          break;
        }
      }
    },

    draw: function (ctx) {
      var W    = SW.WORLD;          // ~320
      var barW = (W * 2) / n;       // ancho de cada barra en coords mundo
      var maxH = W * 1.85;          // altura maxima de barra (ocupa casi todo el area)

      ctx.save();

      // Etiqueta del algoritmo
      var nombre = ALGO_NAMES[(params.algoritmo - 1) % 4];
      ctx.font      = '13px monospace';
      ctx.fillStyle = 'rgba(205,214,244,0.5)';
      ctx.textAlign = 'center';
      ctx.fillText(nombre.toUpperCase() + ' SORT', 0, -W + 18);

      // Barras: el area va de -W a +W en X, de +W a -W en Y (0 = centro)
      // Dibujamos las barras desde la parte inferior (y = +W) hacia arriba
      var baseY = W;  // coordenada Y de la base de las barras

      for (var i = 0; i < n; i++) {
        var x = -W + i * barW;
        var h = arr[i] * maxH;
        // color de la barra
        var color;
        if (done) {
          color = C_DONE;
        } else {
          color = highlight[i] || C_BAR;
        }

        var gap  = barW > 3 ? 1 : 0;
        var bw   = barW - gap;

        ctx.fillStyle = color;

        // Brillo suave en barras activas
        if (highlight[i] && !done) {
          ctx.shadowColor = color;
          ctx.shadowBlur  = 8;
        } else {
          ctx.shadowBlur = 0;
        }

        // Rectangulo: en coords mundo Y positivo es arriba (canvas invierte, pero
        // el motor ya aplica la camara; aqui el eje Y del canvas va hacia abajo,
        // asi que baseY es la parte de abajo y restamos h para subir)
        ctx.fillRect(x + gap * 0.5, baseY - h, bw, h);
      }

      ctx.shadowBlur = 0;

      // Indicador "DONE" cuando termina
      if (done) {
        ctx.font      = '15px monospace';
        ctx.fillStyle = C_DONE;
        ctx.textAlign = 'center';
        ctx.shadowColor = C_DONE;
        ctx.shadowBlur  = 12;
        ctx.fillText('ORDENADO', 0, -W + 36);
        ctx.shadowBlur = 0;
      }

      ctx.restore();
    }
  };
});
