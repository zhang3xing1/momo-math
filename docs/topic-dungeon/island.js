// All scene positions use the same 760 × 620 view box as the HTML controls.
const points = [[96,500],[238,467],[488,512],[647,456],[643,331],[494,366],
  [269,325],[106,365],[132,222],[277,190],[467,241],[606,174]];
function landscape(mainMap) {
  let seed=41;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const forest = (x,y,s=1)=>'<use href="#pine" transform="translate('+x+' '+y+') scale('+s+')"/>';
  let scenery='',trees='',foam='';
  for(let i=0;i<290;i++){
    const x=rand()*760, y=150+rand()*470;
    scenery+='<use href="#'+(i%6?'grass':'flower')+'" x="'+x+'" y="'+y+'"/>';
  }
  for(let i=0;i<52;i++) scenery+=forest(i*16-20,132+rand()*38,.36+rand()*.45);
  for(let i=0;i<70;i++) foam+='<path d="M'+(rand()*110-55)+' '+(rand()*530+90)+'h'+(rand()*15+4)+'"/>';
  const clumps=[[5,260],[24,422],[715,232],[568,308],[210,283],[555,454],[132,601],[619,612],[728,551],[34,576],[450,174],[286,611],[707,394]];
  const spots=clumps.flatMap(([x,y])=>Array.from({length:6},()=>[x+rand()*91-45,y+rand()*50-25,.65+rand()*.67]));
  for(const spot of spots.sort((a,b)=>a[1]-b[1])) trees+=forest(...spot);
  const path='M-10 568 Q44 559 96 500 T238 467 L488 512 Q577 535 647 456 T643 331 Q603 310 494 366 L269 325 Q187 306 106 365 Q52 273 132 222 Q205 164 277 190 L467 241 Q552 261 606 174';
  const river='M331 96 Q387 175 370 231 T383 357 T343 510 T403 650';
  const bridges=[[371,215],[382,346],[347,487]].map(([x,y])=>'<use href="#bridge" transform="translate('+x+' '+y+') rotate(11)"/>').join('');
  const chests=mainMap?[0,1,2,3,4,5,6,7,8,9,10].map(n=>'<use href="#chest" x="'+points[n][0]+'" y="'+points[n][1]+'"/>').join(''):'';
  return `<svg viewBox="0 0 760 620" aria-hidden="true" class="world" xmlns="http://www.w3.org/2000/svg">
  <defs>
   <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#72c6ca"/><stop offset="1" stop-color="#fff1bc"/></linearGradient>
   <linearGradient id="field" x2=".2" y2="1"><stop stop-color="#96c66f"/><stop offset=".57" stop-color="#b1d477"/><stop offset="1" stop-color="#79b167"/></linearGradient>
   <g id="pine"><ellipse rx="25" ry="9" cx="5" cy="0" fill="#245841" opacity=".21"/><path d="M-4 1v-25h8V1" fill="#825534"/>
   <path d="M0-78L17-44H11L24-21H17L28-9Q0 4-27-9L-16-23H-22L-10-44H-16Z" fill="#1a6252"/>
   <path d="M0-78L-17-44L-10-45L-22-21L-11-24L-26-9L-7-14L3-30L-5-27L5-49L-3-48L4-65Z" fill="#3e9260"/>
   <path d="M0-78L-15-46L-5-51L3-68Z" fill="#80bc61"/></g>
   <g id="grass"><path d="M-5-3l4 4 1-7 2 6 4-5" stroke="#609657" stroke-width="2" opacity=".52" fill="none"/></g>
   <g id="flower"><circle r="3.8" fill="#fff7c4"/><circle r="2" fill="#f79e38"/><circle cx="7" cy="-4" r="2.4" fill="#fff5bd"/></g>
   <g id="bridge"><rect x="-62" y="-13" width="124" height="38" rx="4" fill="#705237"/>
    <path d="M-59 2H60" stroke="#d79250" stroke-width="33" stroke-dasharray="10 2"/>
    <path d="M-60 -19H60 M-60 15H60" stroke="#885235" stroke-width="6"/>
    <path d="M-60 -22H60 M-60 12H60" stroke="#f0b770" stroke-width="4"/>
    <path d="M-56 -23H58 M-56 11H58" stroke="#764531" stroke-width="12" stroke-dasharray="7 29"/></g>
   <g id="chest" stroke="#65482f" stroke-width="3" stroke-linejoin="round"><ellipse rx="27" ry="10" cy="12" fill="#365b35" stroke="none" opacity=".32"/><rect x="-20" y="-15" width="40" height="29" rx="3" fill="#9e542c"/><path d="M-21 0v-12q0-8 7-8h28q7 0 7 8V0Z" fill="#e5953e"/><path d="M-14-19V13M14-19V13" stroke="#ffdb70" stroke-width="5"/><rect x="-5" y="-4" width="10" height="11" fill="#ffdb70"/></g>
   <g id="tower" stroke="#454837" stroke-width="3" stroke-linejoin="round"><path fill="#e5cc99" d="M-20 0v-64h40V0Z"/><path stroke="none" fill="#b69b7a" d="M5-61h13v58H5Z"/><path fill="#1e4f4a" d="M-5-28v-17q5-10 10 0v17Z"/><path fill="#c85731" d="M-25-62L0-108 25-62Z"/><path fill="#fa9945" stroke="none" d="M-21-64L0-103 3-64Z"/><path d="M0-107v-26m1 1 24 6-24 9" fill="#ffcb52"/></g>
  </defs>
  <path fill="url(#sky)" d="M0 0H760V180H0Z"/><circle fill="#ffe5a2" cx="437" cy="65" r="40"/>
  <path d="M0 106L105 15l116 88 69-55 58 39 43-23 60 46 83-79 73 56 86-74 67 58v103H0Z" fill="#76a69b"/>
  <path d="M60 54l45-39 57 43-39-12-13 12-19-14ZM650 50l43-37 40 35-28-10-12 8-12-9Z" fill="#f2f2dc"/>
  <path d="M0 78l113 50 79-60 89 55 58-32 101 43 78-59 78 55 164-60v128H0Z" fill="#428476"/>
  <path d="M0 146Q210 112 380 142T760 124V620H0Z" fill="url(#field)"/>
  ${scenery}
  <path d="${river}" stroke="#639356" stroke-width="104" fill="none"/>
  <path d="${river}" stroke="#b3e8cb" stroke-width="90" fill="none"/><path d="${river}" stroke="#4db7b6" stroke-width="79" fill="none"/>
  <g transform="translate(365) scale(.47 1)" stroke="#b5f7db" stroke-width="3" stroke-linecap="round">${foam}</g>
  <path d="${path}" stroke="#caab68" stroke-width="36" fill="none"/><path d="${path}" stroke="#f5d590" stroke-width="29" fill="none"/><path d="${path}" stroke="#ca9c5f" stroke-width="4" stroke-dasharray="4 11" stroke-linecap="round" fill="none"/>
  ${bridges}${trees}${chests}
  <g transform="translate(606 170)"><ellipse rx="97" ry="19" fill="#33513e" opacity=".38"/>
   <path d="M-53 0V-72h11v10h14v-10h13v10h10v-10H6v10h11v-10h13v10h13v-10h10V0Z" stroke="#454837" stroke-width="3" fill="#d7bb8a"/>
   <use href="#tower" x="-51"/><use href="#tower" x="51"/>
   <path d="M-23 0V-24a23 23 0 0146 0V0" stroke="#ffdf87" stroke-width="6" fill="#185954"/><path d="M-14 0v-24a14 14 0 0128 0V0" fill="#83e6c3"/>
   <path d="M0-38l4 13 10 3-10 4-4 12-4-12-10-4 10-3Z" fill="#fffac7"/></g></svg>`;
}
