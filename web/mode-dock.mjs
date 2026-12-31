import {icon} from './pictograms.mjs'
import {languages} from './languages.mjs'
import {ACTIONS,DEFAULTS} from './signs/index.mjs'

// The guide shares the workspace locales and can also switch to Turkish.
const locales=['en','de','fr','it','zh','es','ru','tr']
const copy={
 desktop:['Desktop','Desktop','Bureau','Desktop','桌面','Escritorio','Рабочий стол','Masaüstü'],
 slides:['Slides','Folien','Diaporama','Diapositive','幻灯片','Diapositivas','Слайды','Sunum'],
 classic:['3D viewer','3D-Ansicht','Visionneuse 3D','Visore 3D','3D 查看器','Visor 3D','Просмотр 3D','3B Sunumlar'],
 studio:['3D Studio','3D-Studio','Studio 3D','Studio 3D','3D 工作室','Estudio 3D','Студия 3D','3B Stüdyo'],
 learning:['Learning','Lernen','Apprentissage','Apprendimento','学习','Aprendizaje','Адаптация','Öğrenme'],
 book:['Gesture guide','Gestenübersicht','Guide des gestes','Guida ai gesti','手势指南','Guía de gestos','Справка по жестам','Hareket rehberi'],
 title:['Gestures & actions','Gesten und Aktionen','Gestes et actions','Gesti e azioni','手势与操作','Gestos y acciones','Жесты и действия','El hareketleri ve aksiyonlar'],
 documents:['Documents','Dokumente','Documents','Documenti','文档','Documentos','Документы','Belgeler'],
 navigate:['Next / previous','Weiter / zurück','Suivant / précédent','Avanti / indietro','下一页 / 上一页','Siguiente / anterior','Вперёд / назад','İleri / geri'],
 swipe:[
  'Use either hand. Sweep your arm, turn your wrist or flick your fingers. Move to your left for next, to your right for previous.',
  'Mit einer der Hände oder nur den Fingern nach links wischen, um vorzugehen, nach rechts, um zurückzugehen.',
  'Balayez de la main gauche ou droite, ou des doigts. Vers votre gauche pour avancer, vers votre droite pour revenir.',
  'Muovi una mano o solo le dita verso la tua sinistra per avanzare, verso destra per tornare indietro.',
  '用任意一只手或只用手指向自己左侧挥动前进，向右挥动后退。',
  'Mueve una mano o solo los dedos hacia tu izquierda para avanzar y hacia tu derecha para volver.',
  'Взмах любой рукой или пальцами влево от себя для перехода вперёд, вправо для возврата.',
  'Sağ veya sol elini sağdan sola kaydırırsan ileri, soldan sağa kaydırırsan geri gidersin. Bileğini kısa bir tokat hareketiyle çevirebilir veya avucun sabitken parmaklarını savurabilirsin.'
 ],
 thumb:[
  'Hold your thumb up for next or down for previous. Lower your hand between commands.',
  'Daumen hoch für weiter, runter für zurück. Dazwischen die Hand senken.',
  'Pouce levé pour avancer, baissé pour revenir. Baissez la main entre les commandes.',
  'Pollice in su per avanzare, in giù per tornare indietro. Abbassa la mano tra i comandi.',
  '拇指向上前进，向下后退。两次操作之间放下手。',
  'Pulgar arriba para avanzar y abajo para volver. Baja la mano entre gestos.',
  'Большой палец вверх для перехода вперёд, вниз для возврата. Между командами опускайте руку.',
  'Başparmağını yukarı tutarsan ileri, aşağı tutarsan geri gidersin. Komutlar arasında elini indir.'
 ],
 cursor:['Pointer','Zeiger','Pointeur','Puntatore','指针','Puntero','Указатель','İmleç'],
 point:['Point with your index finger.','Mit dem Zeigefinger zeigen.','Pointez avec l’index.','Indica con l’indice.','用食指指向目标。','Señala con el índice.','Укажите цель указательным пальцем.','İşaret parmağınla göster.'],
 click:['Click / double-click','Klick / Doppelklick','Clic / double-clic','Clic / doppio clic','单击 / 双击','Clic / doble clic','Щелчок / двойной щелчок','Sol tık / çift tık'],
 pinch:[
  'Touch thumb to index finger and release. Repeat for a double-click. Optional dwell click after 1.2 s.',
  'Daumen und Zeigefinger zusammenführen und lösen. Für Doppelklick wiederholen. Optional 1,2 s stillhalten.',
  'Joignez le pouce et l’index, puis relâchez. Répétez pour un double-clic. Clic fixe en option après 1,2 s.',
  'Unisci pollice e indice e rilascia. Ripeti per il doppio clic. Clic automatico opzionale dopo 1,2 s.',
  '拇指与食指捏合后松开，重复可双击。也可启用悬停 1.2 秒单击。',
  'Junta el pulgar y el índice y suelta. Repite para hacer doble clic. Puedes activar el clic al mantener 1,2 s.',
  'Соедините большой и указательный пальцы и отпустите. Для двойного щелчка повторите. Можно включить щелчок при удержании 1,2 с.',
  'Baş ve işaret parmağını birleştirip aç. Çift tık için tekrarla. Sabit tıklamayı açarsan 1,2 sn aynı noktayı göstermen yeterli.'
 ],
 drag:['Drag and drop','Ziehen und ablegen','Glisser-déposer','Trascina e rilascia','拖放','Arrastrar y soltar','Перетаскивание','Sürükle ve bırak'],
 hold:['Pinch for 0.5 s, move, then release.','0,5 s zusammenhalten, bewegen und lösen.','Pincez pendant 0,5 s, déplacez et relâchez.','Stringi per 0,5 s, sposta e rilascia.','捏合 0.5 秒后移动再松开。','Mantén la pinza 0,5 s, mueve y suelta.','Сведите пальцы на 0,5 с, переместите и отпустите.','Yarım saniye kıstır, elini taşı ve bırak.'],
 right:['Right-click','Rechtsklick','Clic droit','Clic destro','右键单击','Clic derecho','Правая кнопка','Sağ tık'],
 middle:['Touch thumb to middle finger and release, index extended.','Bei gestrecktem Zeigefinger Daumen und Mittelfinger zusammenführen und lösen.','Index tendu, joignez le pouce et le majeur puis relâchez.','Tieni disteso l’indice, unisci pollice e medio e rilascia.','伸直食指，拇指与中指捏合后松开。','Con el índice extendido, junta el pulgar y el dedo medio y suelta.','Вытяните указательный палец, соедините большой и средний, затем отпустите.','İşaret parmağın açıkken baş ve orta parmağını birleştirip bırak.'],
 scroll:['Scroll','Scrollen','Défilement','Scorrimento','滚动','Desplazar','Прокрутка','Kaydırma'],
 victory:['Make a V and move up or down.','Ein V bilden und auf oder ab bewegen.','Formez un V et montez ou descendez la main.','Forma una V e muovi la mano in alto o in basso.','比出 V 手势并上下移动。','Forma una V y mueve la mano arriba o abajo.','Покажите V и перемещайте руку вверх или вниз.','İki parmağınla V yapıp elini yukarı veya aşağı taşı.'],
 pair:['Enable two hands','Zwei Hände aktivieren','Activer les deux mains','Attiva due mani','启用双手','Activar dos manos','Включите обе руки','İki el seçeneğini aç'],
 zoom:['Zoom','Zoom','Zoom','Zoom','缩放','Zoom','Масштаб','Yakınlaştır / uzaklaştır'],
 dual:['Pinch with both hands, wait briefly, then move them apart or together.','Beide Hände kurz in Pinzettenhaltung halten, dann auseinander- oder zusammenführen.','Pincez des deux mains, attendez un instant puis écartez ou rapprochez-les.','Stringi pollice e indice di entrambe le mani, attendi, poi allontana o avvicina le mani.','双手捏合，稍等片刻，再将双手分开或靠拢。','Haz una pinza con cada mano, espera y sepáralas o júntalas.','Сведите пальцы обеих рук, немного подождите и разведите или сблизьте руки.','İki elinle kıstırıp biraz bekle. Ellerini ayır veya yaklaştır.'],
 tasks:['Task view','Taskansicht','Vue des tâches','Visualizzazione attività','任务视图','Vista de tareas','Представление задач','Görev görünümü'],
 fistV:['Fist + V','Faust + V','Poing + V','Pugno + V','握拳 + V','Puño + V','Кулак + V','Yumruk + V'],
 maximize:['Maximize / restore','Maximieren / wiederherstellen','Agrandir / restaurer','Ingrandisci / ripristina','最大化 / 还原','Maximizar / restaurar','Развернуть / восстановить','Büyüt / eski boyuta dön'],
 fistUp:['Fist + thumb up','Faust + Daumen hoch','Poing + pouce levé','Pugno + pollice in su','握拳 + 拇指向上','Puño + pulgar arriba','Кулак + большой палец вверх','Yumruk + başparmak yukarı'],
 minimize:['Minimize','Minimieren','Réduire','Riduci a icona','最小化','Minimizar','Свернуть','Küçült'],
 fistDown:['Fist + thumb down','Faust + Daumen runter','Poing + pouce baissé','Pugno + pollice in giù','握拳 + 拇指向下','Puño + pulgar abajo','Кулак + большой палец вниз','Yumruk + başparmak aşağı'],
 palms:['Move both open palms apart or together.','Beide offenen Hände auseinander- oder zusammenführen.','Écartez ou rapprochez les deux mains ouvertes.','Allontana o avvicina le mani aperte.','双手张开，分开或靠拢。','Separa o junta las dos manos abiertas.','Разведите или сблизьте раскрытые ладони.','İki açık avucunu ayır veya yaklaştır.'],
 pan:['Pan a zoomed page','Vergrößerte Seite verschieben','Déplacer la page agrandie','Sposta la pagina ingrandita','平移放大后的页面','Mover la página ampliada','Сдвиг увеличенной страницы','Büyütülmüş sayfayı taşı'],
 move:['Pinch and move your hand.','Daumen und Zeigefinger zusammenhalten und die Hand bewegen.','Pincez et déplacez la main.','Unisci pollice e indice e muovi la mano.','捏合并移动手。','Haz una pinza y mueve la mano.','Сведите большой и указательный пальцы и двигайте рукой.','Baş ve işaret parmağını birleştirip elini taşı.'],
 html:['Interactive HTML','Interaktives HTML','HTML interactif','HTML interattivo','交互式 HTML','HTML interactivo','Интерактивный HTML','Etkileşimli HTML'],
 select:['Point, pinch and release on a button. Pinch and move to rotate supported 3D models.','Auf eine Schaltfläche zeigen, Finger zusammenführen und lösen. Bei unterstützten 3D-Modellen zum Drehen die Hand dabei bewegen.','Pointez un bouton, pincez puis relâchez. Pincez et déplacez la main pour tourner les modèles 3D compatibles.','Indica un pulsante, stringi e rilascia. Stringi e muovi la mano per ruotare i modelli 3D compatibili.','指向按钮，捏合后松开。捏合并移动手可旋转支持此功能的 3D 模型。','Señala un botón, haz una pinza y suelta. Mantén la pinza y mueve la mano para girar modelos 3D compatibles.','Укажите на кнопку, сведите и отпустите пальцы. Для вращения совместимой 3D-модели сведите пальцы и двигайте рукой.','Düğmeyi göster, kıstır ve bırak. Desteklenen 3B modelleri döndürmek için kıstırıp elini taşı.'],
 rotate:['Rotate','Drehen','Rotation','Rotazione','旋转','Girar','Поворот','Döndür'],
 orbit:['You can also enable rotation by pointing.','Alternativ Drehen durch Zeigen aktivieren.','Vous pouvez aussi activer la rotation par pointage.','Puoi attivare la rotazione con il dito.','也可启用指向旋转。','También puedes activar el giro al señalar.','Также можно включить вращение указательным пальцем.','Alternatif olarak “İşaretle döndür” seçeneğini aç.'],
 select3D:['Select','Auswählen','Sélectionner','Seleziona','选择','Seleccionar','Выбор','Seç'],
 dwell:['With selection enabled, point at a button for 1 s.','Bei aktiver Auswahl 1 s auf eine Schaltfläche zeigen.','Si la sélection est activée, pointez un bouton pendant 1 s.','Se la selezione è attiva indica un pulsante per 1 s.','启用选择后，指向按钮并保持 1 秒。','Si la selección está activa, señala un botón durante 1 s.','Включите выбор и укажите на кнопку на 1 с.','Seçim açıkken düğmeyi 1 sn göster.'],
 raise:['Move one palm up or down.','Eine offene Hand auf oder ab bewegen.','Montez ou descendez une main ouverte.','Alza o abbassa una mano aperta.','上下移动一只张开的手。','Sube o baja una mano abierta.','Перемещайте открытую ладонь вверх или вниз.','Tek açık avucunu yukarı veya aşağı taşı.'],
 studioTurn:['Point first, then pinch and move. Pinch with both hands to zoom or turn like a steering wheel.','Erst zeigen, dann Finger zusammenführen und bewegen. Mit beiden Händen zoomen oder wie am Lenkrad drehen.','Pointez, pincez puis déplacez. Pincez des deux mains pour zoomer ou tourner comme un volant.','Indica, stringi e sposta. Stringi con le due mani per ingrandire o girare come un volante.','先指向，再捏合移动。双手捏合可缩放或像转方向盘一样旋转。','Señala, haz una pinza y mueve la mano. Con ambas manos en pinza, amplía o gira como un volante.','Сначала укажите, затем сведите пальцы и двигайте рукой. Сведите пальцы обеих рук для масштабирования или поворота, как у руля.','Önce işaret et, sonra kıstırıp taşı. İki elinle kıstırıp ellerini ayır, yaklaştır veya direksiyon gibi çevir.'],
 pairTurn:[
  'Move both hands together to rotate, or apart to zoom. Use open palms or pinch with both hands.',
  'Beide Hände gemeinsam bewegen zum Drehen, auseinander zum Zoomen. Hände öffnen oder beide in Pinzettenhaltung halten.',
  'Déplacez les deux mains ensemble pour tourner, écartez-les pour zoomer. Gardez les mains ouvertes ou pincez des deux mains.',
  'Muovi le mani insieme per ruotare o separale per ingrandire. Tieni i palmi aperti oppure stringi pollice e indice su entrambe le mani.',
  '双手同向移动可旋转，分开可放大。可同时张开手掌或同时捏合。',
  'Mueve ambas manos juntas para girar o sepáralas para ampliar. Usa las palmas abiertas o una pinza con cada mano.',
  'Двигайте руки вместе для поворота или разведите их для увеличения. Можно раскрыть обе ладони или соединить пальцы обеих рук.',
  'İki elini birlikte taşırsan model döner, ayırırsan büyür. İki avucunu açabilir veya iki elinle de kıstırabilirsin.'
 ],
 together:['Move both open palms together to your left or right.','Beide offenen Hände gemeinsam nach links oder rechts bewegen.','Déplacez les deux mains ouvertes ensemble vers la gauche ou la droite.','Sposta entrambe le mani aperte insieme a sinistra o destra.','双手张开，同时向左或向右移动。','Desliza las dos manos abiertas a la vez hacia la izquierda o derecha.','Двигайте обе раскрытые ладони вместе влево или вправо.','İki açık avucunu birlikte sola veya sağa taşı.'],
 camera:['Camera','Kamera','Caméra','Fotocamera','摄像头','Cámara','Камера','Kamera'],
 pause:['Pause / resume','Pause / fortsetzen','Pause / reprise','Pausa / riprendi','暂停 / 恢复','Pausar / reanudar','Пауза / продолжить','Beklet / sürdür'],
 centre:['Open palm in the centre for 1.1 s. Lower it before repeating.','Offene Hand 1,1 s in der Mitte halten. Vor der Wiederholung senken.','Gardez la main ouverte au centre 1,1 s. Baissez-la avant de recommencer.','Palmo aperto al centro per 1,1 s. Abbassalo prima di ripetere.','张开手掌，置于中央 1.1 秒。重复前先放下手。','Palma abierta en el centro 1,1 s. Baja la mano antes de repetir.','Открытая ладонь по центру на 1,1 с. Перед повтором опустите руку.','Açık avucunu ortada 1,1 sn tut. Tekrarlamadan önce elini indir.'],
 off:['Camera off','Kamera aus','Couper la caméra','Spegni la fotocamera','关闭摄像头','Apagar cámara','Выключить камеру','Kamerayı kapat'],
 corner:['Open palm at the top right for 2.2 s.','Offene Hand oben rechts für 2,2 s.','Main ouverte en haut à droite pendant 2,2 s.','Palmo aperto in alto a destra per 2,2 s.','在右上方张开手掌保持 2.2 秒。','Palma abierta arriba a la derecha 2,2 s.','Открытая ладонь вверху справа на 2,2 с.','Açık avucunu sağ üstte 2,2 sn tut.'],
 keys:['F8 pauses control. F10 exits the Windows app.','F8 pausiert die Steuerung. F10 beendet die Windows-App.','F8 suspend les commandes. F10 ferme l’application Windows.','F8 sospende i comandi. F10 chiude l’app Windows.','F8 暂停控制。F10 退出 Windows 应用。','F8 pausa el control. F10 cierra la aplicación de Windows.','F8 приостанавливает управление. F10 закрывает приложение Windows.','F8 kontrolü durdurur. F10 Windows uygulamasını kapatır.']
}

const cards=[
 [['desktop'],[['cursor','point'],['click','pinch'],['right','middle'],['drag','hold'],['scroll','victory']]],
 [['desktop','pair'],[['zoom','dual'],['tasks','fistV'],['maximize','fistUp'],['minimize','fistDown']]],
 [['documents'],[['cursor','point'],['scroll','victory'],['zoom','palms'],['pan','move'],['html','select']]],
 [['navigate'],[['desktop+documents+slides+classic','swipe'],['documents+slides','thumb'],['slides','together']]],
 [['classic'],[['rotate','move','orbit'],['zoom','raise','pairTurn'],['select3D','dwell'],['studio','studioTurn']]],
 [['camera'],[['pause','centre'],['off','corner'],['F8 / F10','keys']]]
]

const $=id=>document.getElementById(id)
const element=(tag,text)=>{
 const node=document.createElement(tag)
 node.textContent=text
 return node
}

export function installDock({changePanel,local,signs}){
 let language
 const dock=$('modeDock'),book=$('gestureBook'),dialog=$('gestureDialog')
 const toggle=$('guideLanguage'),close=$('guideClose')
 const buttons=dock.querySelectorAll('[data-panel]')
 icon(book.querySelector('i'),'hand')
 for(const button of buttons){
  button.hidden=!local
  button.onclick=()=>changePanel(button.dataset.panel)
 }
 const label=(key,lang)=>copy[key]?.[locales.indexOf(lang)]??key
 function update(){
  language=$('language').value
  const t=key=>label(key,language)
  for(const button of buttons){
   const id=button.dataset.panel
   if(id!=='training')button.querySelector('span').textContent=t(id)
  }
  dock.setAttribute('aria-label',t('title'))
  book.querySelector('span').textContent=t('book')
 }
 function render(lang){
  const t=key=>label(key,lang)
  dialog.lang=lang
  $('gestureHeading').textContent=t('title')
  close.title=languages[lang].close
  close.setAttribute('aria-label',close.title)
  toggle.hidden=language==='tr'
  toggle.lang=lang==='tr'?language:'tr'
  toggle.textContent=lang==='tr'?$('language').selectedOptions[0].textContent:'Türkçe'
  $('guideCards').replaceChildren(...cards.map(([heading,rows])=>{
   const group=document.createElement('section')
   const list=document.createElement('dl')
   group.append(element('h3',heading.map(t).join(' · ')),list)
   for(const [action,...moves] of rows){
    list.append(element('dt',action.split('+').map(t).join(' · ')),element('dd',moves.map(t).join(' ')))
   }
   if(heading[0]==='camera'){
    const text=languages[lang]
    const poses=document.createElement('dd')
    poses.className='guideSigns'
    for(const action of ACTIONS){
     const pose=element('span',text[action])
     if(signs.custom[action])pose.append(' · '+text.custom)
     else{
      const img=new Image()
      img.src='signs/'+DEFAULTS[action]+'.svg'
      img.alt=''
      pose.prepend(img)
     }
     poses.append(pose)
    }
    list.append(element('dt',text.signMode),element('dd',text.signHint),poses)
   }
   return group
  }))
  dialog.scrollTop=0
 }
 $('language').addEventListener('change',update)
 book.onclick=()=>{render(language);dialog.showModal()}
 toggle.onclick=()=>render(dialog.lang==='tr'?language:'tr')
 close.onclick=()=>dialog.close()
 // Scrolling the reference must not turn pages in the document behind it.
 dialog.addEventListener('keydown',event=>{if(event.key!=='F8')event.stopPropagation()})
 update()
}
