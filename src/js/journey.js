// Анімована подорож: 3D-сцена і все, що рухається за скролом.
// Окремий файл, бо запускається після першого кадру сторінки (див. main.js).

// Першою: визначає, чи є WebGL, і ставить is-static для решти
import './scene-loader';

import './journey-scroll';
import './panels-animation';
import './progress-handler';
import './touch-glide';
