import React, { useState, useRef, useEffect } from 'react';
import { Download, Copy, Check, Upload, Trash2, Save, Image as ImageIcon, Hand, PenTool, Undo2, Sun, Moon, ArrowLeft, BookOpen, Layers, Settings, Brain, Database, FileJson, FileImage, Play } from 'lucide-react';
import pyCode from '../desktop_app.py?raw';
import aiCode from '../ai_training_pipeline.py?raw';

const tools = {
    active: { label: 'Активная область', color: 'rgb(0, 255, 0)', hex: '#00ff00'},
    hole: { label: 'Корональная дыра', color: 'rgb(138, 43, 226)', hex: '#8a2be2'},
    filament: { label: 'Волокно', color: 'rgb(0, 255, 255)', hex: '#00ffff'},
    prominence: { label: 'Протуберанец', color: 'rgb(255, 0, 255)', hex: '#ff00ff'},
    cme: { label: 'Выброс масс (КВМ)', color: 'rgb(50, 205, 50)', hex: '#32cd32'},
    defect: { label: 'Дефект', color: 'rgb(0, 0, 255)', hex: '#0000ff'}
};

type Point = { x: number, y: number };
type Polygon = { tool: keyof typeof tools, points: Point[] };

function WebVersion() {
   const [theme, setTheme] = useState<'dark'|'light'>('dark');
   const [mode, setMode] = useState<'draw' | 'pan'>('draw');
   const [currentTool, setCurrentTool] = useState<keyof typeof tools>('active');
   const [strokeWidth, setStrokeWidth] = useState(2);
   const [fillOpacity, setFillOpacity] = useState(40);
   const [imageSrc, setImageSrc] = useState<string | null>(null);
   const [imageObj, setImageObj] = useState<HTMLImageElement | null>(null);
   
   const [fileName, setFileName] = useState<string>("image.jpg");
   const [polygons, setPolygons] = useState<Polygon[]>([]);
   const [currentPoints, setCurrentPoints] = useState<Point[]>([]);
   
   // Canvas Pan & Zoom State
   const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
   const [isInteracting, setIsInteracting] = useState(false);
   const lastMousePos = useRef<Point | null>(null);
   
   const fileInputRef = useRef<HTMLInputElement>(null);
   const canvasRef = useRef<HTMLCanvasElement>(null);
   const containerRef = useRef<HTMLDivElement>(null);

   const isDark = theme === 'dark';

   useEffect(() => {
       if (imageSrc) {
           const img = new Image();
           img.onload = () => {
               setImageObj(img);
               setPolygons([]);
               
               // auto-fit initially
               if (containerRef.current) {
                   const cRect = containerRef.current.getBoundingClientRect();
                   const scaleX = cRect.width / img.width;
                   const scaleY = cRect.height / img.height;
                   const scale = Math.min(scaleX, scaleY) * 0.9;
                   const x = (cRect.width - img.width * scale) / 2;
                   const y = (cRect.height - img.height * scale) / 2;
                   setTransform({ x, y, scale });
               }
           };
           img.src = imageSrc;
       }
   }, [imageSrc]);

   useEffect(() => {
       draw();
   }, [imageObj, transform, polygons, currentPoints, strokeWidth, fillOpacity]);

   const draw = () => {
       const canvas = canvasRef.current;
       const container = containerRef.current;
       if (!canvas || !container || !imageObj) return;
       const ctx = canvas.getContext('2d');
       if (!ctx) return;
       
       canvas.width = container.clientWidth;
       canvas.height = container.clientHeight;
       
       ctx.clearRect(0, 0, canvas.width, canvas.height);
       
       ctx.save();
       ctx.translate(transform.x, transform.y);
       ctx.scale(transform.scale, transform.scale);
       
       ctx.drawImage(imageObj, 0, 0);
       
       // Draw all polygons
       polygons.forEach(poly => {
           drawPolygon(ctx, poly.points, tools[poly.tool].color, true);
       });
       
       // Draw currently active path
       if (currentPoints.length > 0) {
           drawPolygon(ctx, currentPoints, tools[currentTool].color, false);
       }
       
       ctx.restore();
   };

   const drawPolygon = (ctx: CanvasRenderingContext2D, points: Point[], colorStr: string, isClosed: boolean) => {
       if (points.length < 2) return;
       ctx.beginPath();
       ctx.moveTo(points[0].x, points[0].y);
       for(let i=1; i<points.length; i++){
           ctx.lineTo(points[i].x, points[i].y);
       }
       
       if (isClosed && points.length > 2) {
           ctx.closePath();
           ctx.fillStyle = colorStr.replace('rgb', 'rgba').replace(')', `, ${fillOpacity / 100})`);
           ctx.fill();
       }
       
       ctx.strokeStyle = colorStr;
       ctx.lineWidth = strokeWidth / Math.max(0.1, transform.scale); // Keep apparent line width consistent regardless of zoom
       ctx.lineJoin = 'round';
       ctx.lineCap = 'round';
       ctx.stroke();
   };

   const getMapPos = (e: React.MouseEvent | React.WheelEvent | WheelEvent): Point => {
       if (!containerRef.current || !imageObj) return {x:0, y:0};
       const rect = containerRef.current.getBoundingClientRect();
       const mouseX = e.clientX - rect.left;
       const mouseY = e.clientY - rect.top;
       // Inverse transform
       const x = (mouseX - transform.x) / transform.scale;
       const y = (mouseY - transform.y) / transform.scale;
       
       return {
           x: Math.max(0, Math.min(x, imageObj.width)),
           y: Math.max(0, Math.min(y, imageObj.height))
       };
   };

   const handleMouseDown = (e: React.MouseEvent) => {
       if (!imageObj) return;
       setIsInteracting(true);
       
       if (mode === 'pan' || e.button === 1 || e.button === 2) {
           lastMousePos.current = { x: e.clientX, y: e.clientY };
           return;
       }
       
       // Draw mode
       if (e.button === 0) {
           const pos = getMapPos(e);
           setCurrentPoints([pos]);
       }
   };

   const handleMouseMove = (e: React.MouseEvent) => {
       if (!isInteracting || !imageObj) return;
       
       if (mode === 'pan' || e.button === 1 || e.buttons === 4 || e.buttons === 2) {
           if (lastMousePos.current) {
               const dx = e.clientX - lastMousePos.current.x;
               const dy = e.clientY - lastMousePos.current.y;
               setTransform(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
               lastMousePos.current = { x: e.clientX, y: e.clientY };
           }
           return;
       }
       
       if (mode === 'draw' && e.buttons === 1) {
           const pos = getMapPos(e);
           setCurrentPoints(prev => [...prev, pos]);
       }
   };

   const handleMouseUp = () => {
       setIsInteracting(false);
       lastMousePos.current = null;
       
       if (currentPoints.length > 2) {
           setPolygons(prev => [...prev, { tool: currentTool, points: currentPoints }]);
       }
       setCurrentPoints([]);
   };

   const handleWheel = (e: WheelEvent) => {
       e.preventDefault();
       if (!imageObj || !containerRef.current) return;
       
       const rect = containerRef.current.getBoundingClientRect();
       const mouseX = e.clientX - rect.left;
       const mouseY = e.clientY - rect.top;

       const zoomIntensity = 0.1;
       const zoomFactor = e.deltaY < 0 ? (1 + zoomIntensity) : (1 - zoomIntensity);
       
       setTransform(prev => {
           let newScale = prev.scale * zoomFactor;
           newScale = Math.max(0.05, Math.min(newScale, 10)); // bounds
           
           // Keep the point under the mouse consistent
           const newX = mouseX - (mouseX - prev.x) * (newScale / prev.scale);
           const newY = mouseY - (mouseY - prev.y) * (newScale / prev.scale);
           
           return { x: newX, y: newY, scale: newScale };
       });
   };

   useEffect(() => {
       const el = containerRef.current;
       if (el) {
           el.addEventListener('wheel', handleWheel, { passive: false });
           return () => el.removeEventListener('wheel', handleWheel);
       }
   }, [imageObj]); // Re-bind if necessary

   const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
       const file = e.target.files?.[0];
       if (file) {
           if (file.name.toLowerCase().endsWith('.fits') || file.name.toLowerCase().endsWith('.fit')) {
               alert("Вы выбрали FITS. Веб-демо поддерживает только JPG/PNG. Для полных возможностей разметки FITS и получения гелиопроективных координат, перейдите во вкладку 'Python Код' и загрузите настольное приложение.");
               if (fileInputRef.current) fileInputRef.current.value = "";
               return;
           }
           setFileName(file.name);
           const reader = new FileReader();
           reader.onload = (ev) => setImageSrc(ev.target?.result as string);
           reader.readAsDataURL(file);
       }
       if (fileInputRef.current) fileInputRef.current.value = "";
   };
   
   const handleDrop = (e: React.DragEvent) => {
       e.preventDefault();
       const file = e.dataTransfer.files?.[0];
       if (file) {
           if (file.name.toLowerCase().endsWith('.fits') || file.name.toLowerCase().endsWith('.fit')) {
               alert("Вы перетащили FITS. Веб-демо поддерживает только JPG/PNG. Для полных возможностей разметки FITS и получения гелиопроективных координат, перейдите во вкладку 'Python Код' и загрузите настольное приложение.");
               return;
           }
           if (file.type.startsWith('image/')) {
               setFileName(file.name);
               const reader = new FileReader();
               reader.onload = (ev) => setImageSrc(ev.target?.result as string);
               reader.readAsDataURL(file);
           }
       }
   };

   const handleUndo = () => {
       setPolygons(prev => prev.slice(0, -1));
   };

   const handleSave = () => {
       if (!imageObj) return;
       
       const annotations = polygons.map(poly => ({
           class_id: poly.tool,
           class_name: tools[poly.tool].label,
           pixels: poly.points.map(p => [p.x, p.y])
       }));
       
       const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify({
           image_file: fileName,
           annotations: annotations
       }, null, 2));
       
       const a = document.createElement('a');
       a.href = dataStr;
       a.download = 'annotations.json';
       a.click();
   };

   // ================= Welcome Screen ====================
   if (!imageSrc) {
       return (
           <div 
               className={`flex-1 flex flex-col items-center justify-center p-8 transition-colors ${isDark ? 'bg-[#0f1115] text-white' : 'bg-gray-50 text-gray-900'}`}
               onDragOver={(e) => e.preventDefault()}
               onDrop={handleDrop}
           >
                <div className={`max-w-2xl w-full p-12 mt-10 rounded-3xl border-2 border-dashed flex flex-col items-center justify-center text-center transition-all ${isDark ? 'border-gray-700 bg-[#1a1b20]' : 'border-gray-300 bg-white'}`}>
                    <div className={`w-28 h-28 rounded-full mb-8 flex items-center justify-center shadow-lg ${isDark ? 'bg-blue-600/20 text-blue-400' : 'bg-blue-100 text-blue-600'}`}>
                        <Sun size={56} strokeWidth={1.5} />
                    </div>
                    <h2 className="text-3xl font-extrabold tracking-tight mb-4">Solar Annotator Pro</h2>
                    <p className={`text-lg mb-10 max-w-md ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                        Перетащите изображение Солнца сюда (JPG, PNG) или выберите вручную. <br/>
                        <span className="text-sm mt-2 block font-normal">Для работы с FITS в Python установите:<br/><code>pip install numpy astropy matplotlib PyQt6</code></span>
                    </p>
                    <label className="px-8 py-4 bg-blue-600 hover:bg-blue-700 text-white shadow-xl shadow-blue-900/20 rounded-xl cursor-pointer font-bold text-lg transition-transform active:scale-95 flex gap-3 items-center">
                        <Upload size={24} />
                        Выбрать изображение...
                        <input type="file" accept=".png,.jpg,.jpeg,.bmp,.fits,.fit" className="hidden" onChange={handleFileChange} />
                    </label>
                </div>
           </div>
       );
   }

   // ================= Editor Screen ====================
   const panelBg = isDark ? 'bg-[#1a1b20]' : 'bg-white';
   const borderColor = isDark ? 'border-gray-800' : 'border-gray-200';
   const labelColor = isDark ? 'text-gray-400' : 'text-gray-500';

   return (
       <div className={`flex-1 flex overflow-hidden ${isDark ? 'bg-[#0a0c10]' : 'bg-gray-200'}`}>
           {/* Sidebar */}
           <div className={`w-[280px] ${panelBg} flex flex-col p-5 border-r ${borderColor} z-10 shadow-xl shrink-0 overflow-y-auto`}>
               
               {/* Top Actions */}
               <div className="flex gap-2 mb-6">
                   <button onClick={() => { setImageSrc(null); setTransform({x:0, y:0, scale:1}); }} className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg font-medium text-sm border transition-colors ${isDark ? 'bg-gray-800 border-gray-700 hover:bg-gray-700 text-white' : 'bg-gray-50 border-gray-300 hover:bg-gray-100'}`}>
                       <ArrowLeft size={16} /> Назад
                   </button>
                   <button onClick={() => setTheme(isDark ? 'light' : 'dark')} className={`flex items-center justify-center w-10 py-2 rounded-lg border transition-colors ${isDark ? 'bg-gray-800 border-gray-700 hover:bg-gray-700 text-yellow-400' : 'bg-gray-800 border-gray-700 text-white hover:bg-gray-900'}`}>
                       {isDark ? <Sun size={16} /> : <Moon size={16} />}
                   </button>
               </div>

               <div className={`font-bold mb-3 text-xs uppercase tracking-wider ${labelColor}`}>Режим</div>
               <div className="flex bg-gray-500/10 p-1 rounded-xl mb-6">
                   <button 
                       onClick={() => setMode('draw')}
                       className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-semibold transition-all ${mode === 'draw' ? 'bg-blue-600 text-white shadow-md' : 'text-gray-500 hover:text-blue-500'}`}
                   >
                       <PenTool size={16}/> Рисовать
                   </button>
                   <button 
                       onClick={() => setMode('pan')}
                       className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-semibold transition-all ${mode === 'pan' ? 'bg-blue-600 text-white shadow-md' : 'text-gray-500 hover:text-blue-500'}`}
                   >
                       <Hand size={16}/> Двигать
                   </button>
               </div>
               
               <div className={`font-bold mb-3 text-xs uppercase tracking-wider ${labelColor}`}>Семантические Кисти</div>
               <div className="flex flex-col gap-2 mb-6">
                   {(Object.entries(tools) as [keyof typeof tools, typeof tools['active']][]).map(([key, config]) => {
                       const isActive = currentTool === key && mode === 'draw';
                       
                       let bgClass = "transparent";
                       let txtClass = isDark ? "text-gray-300" : "text-gray-600";
                       let brdColor = "transparent";

                       if (isActive) {
                           bgClass = isDark ? "bg-blue-600 text-white" : "bg-blue-600 text-white";
                           txtClass = "text-white";
                           brdColor = config.hex;
                       } else {
                           bgClass = isDark ? "bg-[#252830] hover:bg-[#2d313b]" : "bg-gray-100 hover:bg-gray-200";
                           brdColor = config.hex;
                       }

                       return (
                           <button
                               key={key}
                               onClick={() => { setCurrentTool(key); setMode('draw'); }}
                               className={`text-left px-4 py-3 rounded-xl font-bold transition-all duration-200 ${bgClass} ${txtClass}`}
                               style={{ borderLeft: `8px solid ${brdColor}` }}
                           >
                               {config.label}
                           </button>
                       );
                   })}
               </div>
               
               <div className={`font-bold mb-3 text-xs uppercase tracking-wider ${labelColor}`}>Действия</div>
               <div className="flex flex-col gap-2 mb-8">
                   <button onClick={handleUndo} disabled={polygons.length === 0} className={`flex items-center gap-3 px-4 py-3 rounded-xl font-semibold transition-colors ${isDark ? 'bg-[#252830] hover:bg-[#2d313b] disabled:opacity-30' : 'bg-gray-100 hover:bg-gray-200 disabled:opacity-30'}`}>
                       <Undo2 size={18} className="text-gray-400"/>
                       Отменить последнее
                   </button>
                   <button onClick={() => setPolygons([])} disabled={polygons.length === 0} className={`flex items-center gap-3 px-4 py-3 rounded-xl font-semibold transition-colors disabled:opacity-30 ${isDark ? 'text-red-400 bg-red-900/10 hover:bg-red-900/30 border border-red-900/50' : 'text-red-600 bg-red-50 hover:bg-red-100 border border-red-200'}`}>
                       <Trash2 size={18} />
                       Очистить всё
                   </button>
               </div>

               <div className={`font-bold mb-4 text-xs uppercase tracking-wider ${labelColor}`}>Настройки</div>
               <div className="mb-5">
                   <div className={`flex justify-between text-sm mb-2 font-medium ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                       <span>Толщина границы</span>
                       <span>{strokeWidth} px</span>
                   </div>
                   <input 
                       type="range" min="1" max="10" value={strokeWidth} 
                       onChange={(e) => setStrokeWidth(Number(e.target.value))}
                       className="w-full h-2 rounded-lg appearance-none bg-gray-500/30 accent-blue-500 cursor-pointer"
                   />
               </div>
               <div className="mb-10">
                   <div className={`flex justify-between text-sm mb-2 font-medium ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                       <span>Заливка (Альфа)</span>
                       <span>{fillOpacity}%</span>
                   </div>
                   <input 
                       type="range" min="0" max="100" value={fillOpacity} 
                       onChange={(e) => setFillOpacity(Number(e.target.value))}
                       className="w-full h-2 rounded-lg appearance-none bg-gray-500/30 accent-blue-500 cursor-pointer"
                   />
               </div>
               
               <div className="mt-auto">
                   <button 
                       onClick={handleSave}
                       className="w-full flex items-center justify-center gap-2 px-4 py-4 bg-emerald-500 hover:bg-emerald-600 shadow-lg shadow-emerald-900/20 text-white rounded-xl transition-transform active:scale-95 font-bold text-lg text-center leading-tight"
                   >
                       <Save size={20} />
                       Экспорт разметки<br/>(.json)
                   </button>
               </div>
           </div>

           {/* Canvas Area */}
           <div 
               className="flex-1 overflow-hidden relative" 
               ref={containerRef}
               style={{ 
                   cursor: mode === 'pan' ? (isInteracting ? 'grabbing' : 'grab') : 'crosshair',
                   backgroundImage: isDark ? 'radial-gradient(#1f232b 1px, transparent 1px)' : 'radial-gradient(#d1d5db 1px, transparent 1px)',
                   backgroundSize: '20px 20px'
               }}
           >
               <canvas
                   ref={canvasRef}
                   className="absolute top-0 left-0 outline-none block"
                   onMouseDown={handleMouseDown}
                   onMouseMove={handleMouseMove}
                   onMouseUp={handleMouseUp}
                   onMouseLeave={handleMouseUp}
                   onContextMenu={(e) => e.preventDefault()}
               />
               
               <div className={`absolute bottom-6 right-6 px-4 py-2 rounded-full font-mono text-xs font-bold pointer-events-none shadow-lg ${isDark ? 'bg-black/50 text-white backdrop-blur-sm' : 'bg-white/80 text-black backdrop-blur-sm shadow-black/10'}`}>
                   Масштаб: {Math.round(transform.scale * 100)}%
               </div>
           </div>
       </div>
   );
}


function GuideVersion() {
   return (
       <div className="flex-1 overflow-auto bg-[#0a0c10] text-gray-200 p-8">
           <div className="max-w-4xl mx-auto space-y-12 pb-20">
               <div className="text-center pt-8">
                   <h2 className="text-4xl font-extrabold text-white mb-4">Как пользоваться Solar Annotator Pro</h2>
                   <p className="text-xl text-gray-400">Полный цикл: от разметки данных до обучения собственного искусственного интеллекта.</p>
               </div>

               {/* Step 1 */}
               <div className="bg-[#1a1b20] border border-[#2c2f38] p-8 rounded-3xl shadow-xl relative overflow-hidden">
                   <div className="absolute top-0 right-0 p-8 text-blue-500/5">
                        <Layers size={140} />
                   </div>
                   <h3 className="text-2xl font-black text-white mb-6 flex items-center gap-3">
                       <span className="flex items-center justify-center w-10 h-10 rounded-xl bg-blue-600 text-white text-lg">1</span>
                       Разметка данных (Создание датасета)
                   </h3>
                   <p className="text-gray-400 mb-6 text-lg leading-relaxed max-w-2xl text-left">
                       Чтобы искусственный интеллект понял, как выглядят корональные дыры или волокна, ему нужны примеры.
                   </p>
                   <ul className="space-y-4 mb-4 text-gray-300">
                       <li className="flex gap-4">
                           <div className="mt-1 bg-[#252830] p-2 rounded-lg"><FileImage size={20} className="text-blue-400" /></div>
                           <div>
                               <strong className="text-white block">Выберите инструмент:</strong> 
                               Если у вас обычные JPG/PNG картинки — используйте вкладку <b>«Веб Версия»</b>.<br/>
                               Если у вас научные FITS-снимки — скачайте <b>desktop_app.py</b> во вкладке «Python Инструменты» и запустите у себя на компьютере.
                           </div>
                       </li>
                       <li className="flex gap-4">
                           <div className="mt-1 bg-[#252830] p-2 rounded-lg"><PenTool size={20} className="text-green-400" /></div>
                           <div>
                               <strong className="text-white block">Выделите объекты:</strong>
                               Выбирайте кисти (Активная область, Корональная дыра и т.д.) и аккуратно обводите их на снимках.
                           </div>
                       </li>
                       <li className="flex gap-4">
                           <div className="mt-1 bg-[#252830] p-2 rounded-lg"><FileJson size={20} className="text-emerald-400" /></div>
                           <div>
                               <strong className="text-white block">Сохраните разметку:</strong>
                               Нажмите <b>«Экспорт разметки (.json)»</b>. Сохраните полученный файл рядом со снимком в общую папку датасета.
                           </div>
                       </li>
                   </ul>
               </div>

               {/* Step 2 */}
               <div className="bg-[#1a1b20] border border-[#2c2f38] p-8 rounded-3xl shadow-xl relative overflow-hidden">
                   <div className="absolute top-0 right-0 p-8 text-emerald-500/5">
                        <Database size={140} />
                   </div>
                   <h3 className="text-2xl font-black text-white mb-6 flex items-center gap-3">
                       <span className="flex items-center justify-center w-10 h-10 rounded-xl bg-emerald-600 text-white text-lg">2</span>
                       Подготовка общей папки
                   </h3>
                   <p className="text-gray-400 text-lg leading-relaxed max-w-2xl text-left">
                       У вас должна получиться папка, где лежат только картинки и соответствующие им JSON-файлы с одинаковыми именами.
                   </p>
                   <div className="bg-[#0a0c10] p-4 rounded-xl border border-[#2c2f38] font-mono text-sm text-gray-400 mt-6 inline-block w-full max-w-xl">
                       solar_dataset/<br/>
                       ├── image_01.jpg<br/>
                       ├── image_01.json (по умолчанию скачивается как annotations.json, сохраняйте осторожно)<br/>
                       ├── image_02.png<br/>
                       └── image_02.json
                   </div>
               </div>

               {/* Step 3 */}
               <div className="bg-[#1a1b20] border border-[#2c2f38] p-8 rounded-3xl shadow-xl relative overflow-hidden">
                   <div className="absolute top-0 right-0 p-8 text-purple-500/5">
                        <Brain size={140} />
                   </div>
                   <h3 className="text-2xl font-black text-white mb-6 flex items-center gap-3">
                       <span className="flex items-center justify-center w-10 h-10 rounded-xl bg-purple-600 text-white text-lg">3</span>
                       Обучение нейросети на ваших данных
                   </h3>
                   <ul className="space-y-4 mb-4 text-gray-300">
                       <li className="flex gap-4 items-start">
                           <div className="mt-1 bg-[#252830] p-2 rounded-lg shrink-0"><Play size={20} className="text-purple-400" /></div>
                           <div>
                               <strong className="text-white block">Запуск программы ИИ:</strong> 
                               Откройте вкладку «Python Инструменты» → «Обучение ИИ (YOLOv8)» и скачайте <b>ai_training_pipeline.py</b>. Убедитесь, что установили <code className="bg-gray-800 px-1 rounded text-sm text-gray-300">ultralytics</code> и <code className="bg-gray-800 px-1 rounded text-sm text-gray-300">PyQt6</code>, затем запустите скрипт командой <code className="bg-gray-800 px-1 rounded text-sm text-gray-300">python ai_training_pipeline.py</code>.
                           </div>
                       </li>
                       <li className="flex gap-4 items-start">
                           <div className="mt-1 bg-[#252830] p-2 rounded-lg shrink-0"><Settings size={20} className="text-blue-400" /></div>
                           <div>
                               <strong className="text-white block">Старт обучения:</strong>
                               Программа откроет удобный интерфейс. Во вкладке <b>«Обучение модели»</b> выберите вашу папку <code>solar_dataset</code> и нажмите <b>«Начать обучение»</b>. 
                               <br/><span className="text-sm text-gray-500 mt-1 block">Программа автоматически обработает JSON-координаты, преобразует их в формат YOLOv8-seg и запустит тренировку!</span>
                           </div>
                       </li>
                   </ul>
               </div>

               {/* Step 4 */}
               <div className="bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-blue-900/40 via-[#1a1b20] to-[#1a1b20] border border-blue-900/50 p-8 rounded-3xl shadow-xl">
                   <h3 className="text-2xl font-black text-white mb-6 flex items-center gap-3">
                       <span className="flex items-center justify-center w-10 h-10 rounded-xl bg-blue-500 text-white text-lg shadow-lg shadow-blue-500/50">4</span>
                       Магия в реальном времени! (Инференс)
                   </h3>
                   <p className="text-gray-300 text-lg leading-relaxed mb-6">
                       Когда нейросеть закончит обучение (сохранит файл весов <code>best.pt</code> в папке проекта), перейдите во вкладку <b>«Инференс (Распознавание)»</b>.
                   </p>
                   <ul className="list-disc pl-6 space-y-2 text-gray-400 bg-black/20 p-6 rounded-2xl border border-white/5">
                       <li>Убедитесь, что выбран сохраненный файл <code>best.pt</code>.</li>
                       <li>Загрузите <b>любой новый снимок</b> (даже неподготовленный FITS — приложение автоматически его отмасштабирует).</li>
                       <li>Нажмите <b>«Распознать в реальном времени»</b>.</li>
                       <li className="text-white font-medium">Нейросеть мгновенно найдет корональные дыры, волокна и другие объекты, которые вы ее научили искать!</li>
                   </ul>
               </div>
           </div>
       </div>
   );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'python' | 'web' | 'guide'>('web');
  const [activePythonTab, setActivePythonTab] = useState<'app' | 'ai'>('app');
  const [copied, setCopied] = useState(false);
  
  const currentPythonCode = activePythonTab === 'app' ? pyCode : aiCode;
  
  const handleCopy = () => {
    navigator.clipboard.writeText(currentPythonCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  
  const handleDownload = () => {
    const blob = new Blob([currentPythonCode], { type: 'text/x-python' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activePythonTab === 'app' ? 'desktop_app.py' : 'ai_training_pipeline.py';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
     <div className="h-screen bg-[#0a0c10] flex flex-col font-sans text-gray-200">
        <header className="bg-[#1a1b20] border-b border-[#2c2f38] p-4 shrink-0 flex items-center justify-between shadow-sm z-20">
            <div className="flex items-center gap-3">
                <Sun className="text-yellow-500" size={24} />
                <h1 className="text-xl font-extrabold text-white tracking-tight">Solar Annotator Pro</h1>
            </div>
            <div className="flex bg-[#0f1115] rounded-xl p-1 border border-[#2c2f38]">
                <button 
                  onClick={() => setActiveTab('web')}
                  className={`px-5 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === 'web' ? 'bg-blue-600 text-white shadow-md' : 'text-gray-400 hover:text-white'}`}
                >
                  ⚡ Веб Версия (Демо)
                </button>
                <button 
                  onClick={() => setActiveTab('python')}
                  className={`px-5 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === 'python' ? 'bg-[#252830] border border-[#3c404b] text-white shadow-md' : 'text-gray-400 hover:text-white'}`}
                >
                  🐍 Python Инструменты
                </button>
                <button 
                  onClick={() => setActiveTab('guide')}
                  className={`px-5 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === 'guide' ? 'bg-purple-600 border border-purple-500 text-white shadow-md shadow-purple-900/20' : 'text-gray-400 hover:text-white'}`}
                >
                  📖 Инструкция
                </button>
            </div>
        </header>
        
        {activeTab === 'guide' ? (
           <GuideVersion />
        ) : activeTab === 'python' ? (
           <div className="p-8 max-w-6xl mx-auto w-full flex-1 flex flex-col overflow-hidden">
              <div className="flex bg-[#1a1b20] rounded-xl p-1 border border-[#2c2f38] mb-6 w-max mx-auto">
                <button 
                  onClick={() => setActivePythonTab('app')}
                  className={`px-6 py-2 rounded-lg text-sm font-bold transition-all ${activePythonTab === 'app' ? 'bg-blue-600 text-white shadow-md' : 'text-gray-400 hover:text-white'}`}
                >
                  Настольное приложение (PyQt6)
                </button>
                <button 
                  onClick={() => setActivePythonTab('ai')}
                  className={`px-6 py-2 rounded-lg text-sm font-bold transition-all ${activePythonTab === 'ai' ? 'bg-emerald-600 text-white shadow-md' : 'text-gray-400 hover:text-white'}`}
                >
                  Обучение ИИ (YOLOv8)
                </button>
              </div>

              <div className="flex items-center justify-between mb-6 shrink-0 bg-[#1a1b20] p-6 rounded-2xl border border-[#2c2f38] shadow-lg">
                 <div>
                    <h2 className="text-2xl font-black text-white mb-2">
                        {activePythonTab === 'app' ? 'Python 3 Код для Рабочего Стола' : 'Пайплайн Обучения ИИ'}
                    </h2>
                    <p className="text-gray-400 text-sm flex items-center gap-2">
                       <span className={`w-2 h-2 rounded-full inline-block pointer-events-none animate-pulse ${activePythonTab === 'app' ? 'bg-green-500' : 'bg-emerald-500'}`}></span>
                       {activePythonTab === 'app' 
                         ? 'Полностью автономное приложение на PyQt6 с поддержкой Drag & Drop, Zoom, и темами.' 
                         : 'Автономное GUI приложение на PyQt6 для тренировки YOLOv8 на ваших датасетах и инференса в реальном времени.'}
                    </p>
                 </div>
                 <div className="flex gap-3">
                    <button onClick={handleCopy} className="flex items-center gap-2 px-5 py-3 bg-[#2a2d35] hover:bg-[#363a45] border border-[#3c404b] rounded-xl text-sm font-bold transition-transform active:scale-95 text-white">
                        {copied ? <Check size={18} className="text-green-400" /> : <Copy size={18} />}
                        {copied ? 'Скопировано!' : 'Копировать код'}
                    </button>
                    <button onClick={handleDownload} className="flex items-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-900/20 border border-transparent rounded-xl text-sm font-bold transition-transform active:scale-95 text-white">
                        <Download size={18} />
                        Скачать .py файл
                    </button>
                 </div>
              </div>
              <div className="flex-1 bg-[#121418] border border-[#2c2f38] rounded-2xl overflow-hidden relative shadow-2xl">
                 <pre className="p-8 h-full overflow-auto text-blue-100 font-mono text-[13px] leading-relaxed tabular-nums" style={{scrollbarWidth: 'thin'}}>
                    <code>{currentPythonCode}</code>
                 </pre>
              </div>
           </div>
        ) : (
           <WebVersion />
        )}
     </div>
  );
}
