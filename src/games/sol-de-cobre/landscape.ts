import { font, inks, rider, uri } from './art';

const cactus = `<path d="M-8 0L-7-59Q-36-56-34-90V-117Q-29-127-25-116L-24-86Q-23-70-7-72L-6-163Q0-178 7-163L8-96Q24-97 21-114V-135Q27-146 32-135V-112Q33-85 8-83L10 0Z"/>`;
const tree = `<path d="M1330 726L1370 600 1361 557 1374 502 1324 460 1267 452 1201 418 1261 440 1293 434 1272 419 1255 389 1277 412 1321 431 1362 452 1345 399 1280 367 1232 353 1202 316 1237 344 1302 365 1288 326 1303 340 1313 365 1347 380 1370 418 1387 406 1412 366 1400 410 1374 439 1413 494 1407 541 1441 504 1489 482 1516 443 1540 431 1518 459 1506 492 1455 519 1424 566 1418 593 1447 557 1492 545 1461 559 1420 621 1428 692 1474 728Z"/>`;
const birds = `<path d="M227 283q17-6 29 7 9-19 32-17-21 4-30 25-18-15-31-15M293 311q13-5 20 3 6-12 21-10-15 4-18 16Z"/>`;
const scene = `<defs>
<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#290e24"/><stop offset=".24" stop-color="#a52523"/><stop offset=".51" stop-color="#fa642b"/><stop offset=".68" stop-color="#ffb849"/><stop offset="1" stop-color="#a51e21"/></linearGradient>
<radialGradient id="haze"><stop stop-color="#ffe682"/><stop offset="1" stop-color="#ff5623" stop-opacity="0"/></radialGradient>
<linearGradient id="disk" x2="0" y2="1"><stop stop-color="#fff9c7"/><stop offset="1" stop-color="#ffbc43"/></linearGradient>
<pattern id="etch" width="5" height="5" patternUnits="userSpaceOnUse"><path stroke="#160913" stroke-opacity=".15" d="M0 2h5"/></pattern>
</defs>
<path fill="url(#sky)" d="M0 0H1600V900H0Z"/><circle cx="307" cy="382" r="430" fill="url(#haze)"/>
<circle cx="307" cy="382" r="144" fill="url(#disk)"/>
<path fill="#ffb148" d="M0 324L221 331 80 335ZM129 393L432 398 73 402ZM304 357L600 350 427 360ZM0 461L331 471 0 477Z"/>
<path fill="#75202b" opacity=".73" d="M0 48L120 115 253 140 166 146 370 189 0 134ZM0 189L239 219 30 209 106 228 0 218ZM1600 99L1476 128 1511 136 1102 231 1489 189 1269 245 1600 197ZM1600 229L1320 276 1449 267 1194 303 1600 277Z"/>
<path fill="#ffa638" d="M1600 298L1250 331 1460 320 1338 342 1600 320ZM0 242L167 265 30 256Z"/>
<path fill="#c54423" d="M0 534L102 444 236 513 301 484 370 475 388 430 405 429 412 418 424 429 463 427 487 482 531 488 657 549 1081 528 1155 465 1160 418 1170 409 1173 394 1221 398 1247 460 1370 523 1475 416 1600 507V750H0Z"/>
<path fill="#872126" d="M0 340L99 354 110 366 124 365 137 432 155 451 164 488 256 536 369 573 606 599 902 654 1050 561 1196 530 1293 484 1308 474 1356 461 1470 414 1480 345 1496 328 1500 307 1557 303 1574 339 1600 331V812H0Z"/>
<path fill="#fb6327" d="M124 365L143 430 186 464 151 449ZM164 488L118 480 201 507 175 493 246 531ZM1496 328L1501 309 1508 364 1490 396Z"/>
<path fill="#491725" d="M0 484L159 540 186 541 325 589 497 582 566 635 993 629 1197 546 1224 548 1274 519 1313 536 1375 507 1600 444V900H0Z"/>
<g fill="#32121d">${birds}<g transform="translate(1074 163) scale(.65)">${birds}</g>
<g transform="translate(329 613) scale(.42)">${cactus}</g><g transform="translate(1157 620) scale(.63)">${cactus}</g>
<path d="M0 515L177 583 249 591 323 623 424 600 650 659 1065 665 1323 546 1514 584 1600 561V900H0Z"/></g>
<g fill="#180e19"><g transform="translate(103 712) scale(1.74)">${cactus}</g>
<g transform="translate(212 702) scale(.89)">${cactus}</g>
${tree}
<path d="M0 641L105 628 204 677 314 664 409 701 500 684 784 743 1053 693 1092 710 1220 652 1251 666 1457 619 1600 641V900H0Z"/>
<path d="M24 764L11 557 44 546 66 737ZM382 783L401 611 420 607 412 784ZM1187 789L1170 614 1198 611 1203 785ZM1527 763L1560 511 1594 508 1558 760Z"/>
<path stroke="#160c17" stroke-width="5" fill="none" d="M0 575Q225 684 410 629L523 677M0 609Q248 698 415 661M1074 682L1183 638Q1388 692 1600 534M1075 705L1189 676Q1400 711 1600 589"/>
${[72, 130, 190, 252, 320, 368, 1220, 1285, 1350, 1410, 1480, 1540].map((x) => `<path transform="translate(${x} ${x < 400 ? 575 + x * 0.52 - x * x * 0.00095 : 638 + 0.29 * (x - 1183) - 0.0013 * (x - 1183) ** 2})" d="M-10-10L10 9 6 0 12-11-9 10-6 0Z"/>`).join('')}
</g><path fill="url(#etch)" d="M0 0H1600V900H0Z"/>`;
export const landscape = uri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900">${scene}</svg>`
);
export const cover =
  uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500"><defs>${font}${inks}</defs>
<g transform="scale(.56)">${scene}</g><g transform="translate(346 24) scale(4.8)" fill="#1b0e19">${rider}</g>
<g font-family="Rye,serif" stroke="#230d18" stroke-width="19" paint-order="stroke" text-anchor="middle" fill="url(#gold)">
<text font-size="145" x="226" y="200">SOL</text>
<text font-size="54" x="226" y="260" fill="#fff1c8">– DE –</text>
<text font-size="104" x="232" y="360">COBRE</text></g></svg>`);

// Reframe the horizon above and below the square on tall phones.
export const portrait =
  uri(`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280" viewBox="0 0 720 1280">
<defs><g id="panorama">${scene}</g></defs>
<path d="M0 0H720V1280H0Z" fill="#1a0d18"/>
<use href="#panorama" transform="translate(-18 -32) scale(.51)"/>
<use href="#panorama" transform="translate(-15 738) scale(.61)"/>
</svg>`);
