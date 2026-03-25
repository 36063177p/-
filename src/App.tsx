import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useDropzone } from 'react-dropzone';
import { Upload, Image as ImageIcon, Sparkles, Check, ChevronRight, Loader2, RefreshCw, Key, Download, Plus, Trash2, Library, Palette, Pipette } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { FabricSample, InteriorStyle, Catalog, CustomColor } from './types';
import { analyzeCatalog, generateScene } from './lib/gemini';

// Extend window for AI Studio APIs
declare global {
  interface Window {
    aistudio: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const STYLES: InteriorStyle[] = ['كلاسيكي فاخر', 'مودرن حديث', 'جلسة أرضية', 'اسكندنافي', 'صناعي', 'تصميم ثلاثي الأبعاد'];

export default function App() {
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [samples, setSamples] = useState<FabricSample[]>([]);
  const [catalogs, setCatalogs] = useState<Catalog[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedCatalogId, setSelectedCatalogId] = useState<string | null>(null);
  const [showCatalogManager, setShowCatalogManager] = useState(false);
  const [selectedPrimary, setSelectedPrimary] = useState<string | null>(null);
  const [selectedAccents, setSelectedAccents] = useState<string[]>([]);
  const [customColors, setCustomColors] = useState<CustomColor[]>([]);
  const [selectedStyle, setSelectedStyle] = useState<InteriorStyle>('كلاسيكي فاخر');
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasApiKey, setHasApiKey] = useState(true);

  useEffect(() => {
    const checkKey = async () => {
      try {
        if (window.aistudio?.hasSelectedApiKey) {
          const hasKey = await window.aistudio.hasSelectedApiKey();
          setHasApiKey(hasKey);
        }
      } catch (e) {
        console.error("Failed to check API key", e);
      }
    };
    checkKey();

    // Load catalogs from localStorage
    const saved = localStorage.getItem('fabric_catalogs');
    if (saved) {
      try {
        setCatalogs(JSON.parse(saved));
      } catch (e) {
        console.error("Failed to load catalogs", e);
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('fabric_catalogs', JSON.stringify(catalogs));
  }, [catalogs]);

  const handleOpenKeySelector = async () => {
    try {
      if (window.aistudio?.openSelectKey) {
        await window.aistudio.openSelectKey();
        setHasApiKey(true);
      }
    } catch (e) {
      console.error("Failed to open key selector", e);
    }
  };

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onerror = () => {
      setError("فشل قراءة الملف.");
      setIsAnalyzing(false);
    };
    reader.onload = async (e) => {
      const base64 = e.target?.result as string;
      
      setIsAnalyzing(true);
      setError(null);
      try {
        const analyzedSamples = await analyzeCatalog(base64);
        
        // Crop images client-side
        const img = new Image();
        img.src = base64;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = () => reject(new Error("فشل تحميل الصورة للمعالجة."));
        });
        
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        const finalSamples = analyzedSamples.map(sample => {
          const x = (sample.bounds.x / 1000) * img.width;
          const y = (sample.bounds.y / 1000) * img.height;
          const w = (sample.bounds.width / 1000) * img.width;
          const h = (sample.bounds.height / 1000) * img.height;
          
          canvas.width = w;
          canvas.height = h;
          ctx?.drawImage(img, x, y, w, h, 0, 0, w, h);
          return { ...sample, url: canvas.toDataURL('image/jpeg') };
        });
        
        const newCatalog: Catalog = {
          id: Math.random().toString(36).substr(2, 9),
          name: file.name.split('.')[0],
          imageUrl: base64,
          samples: finalSamples,
          createdAt: Date.now()
        };

        setCatalogs(prev => [newCatalog, ...prev]);
        selectCatalog(newCatalog);
        setShowCatalogManager(false);
      } catch (err: any) {
        console.error(err);
        if (err.message?.includes('403') || err.message?.includes('permission')) {
          setError("تم رفض الوصول إلى API. يرجى التأكد من تكوين مفتاح API بشكل صحيح في إعدادات AI Studio.");
          setHasApiKey(false);
        } else {
          setError("فشل تحليل الكتالوج. يرجى المحاولة مرة أخرى.");
        }
      } finally {
        setIsAnalyzing(false);
      }
    };
    reader.readAsDataURL(file);
  }, []);

  const selectCatalog = (catalog: Catalog) => {
    setOriginalImage(catalog.imageUrl);
    setSamples(catalog.samples);
    setSelectedCatalogId(catalog.id);
    setGeneratedImageUrl(null);
    setSelectedPrimary(null);
    setSelectedAccents([]);
    setError(null);
    setShowCatalogManager(false);
  };

  const addCustomColor = (hex: string) => {
    const newColor: CustomColor = {
      id: `custom-${Date.now()}`,
      hex,
      name: `لون مخصص ${customColors.length + 1}`
    };
    setCustomColors(prev => [...prev, newColor]);
  };

  const removeCustomColor = (id: string) => {
    setCustomColors(prev => prev.filter(c => c.id !== id));
    if (selectedPrimary === id) setSelectedPrimary(null);
    setSelectedAccents(prev => prev.filter(a => a !== id));
  };

  const getColorById = (id: string) => {
    return samples.find(s => s.id === id) || customColors.find(c => c.id === id);
  };

  const toggleSelection = (id: string) => {
    if (selectedPrimary === id) {
      setSelectedPrimary(null);
    } else if (!selectedPrimary) {
      setSelectedPrimary(id);
    } else {
      setSelectedAccents(prev => 
        prev.includes(id) ? prev.filter(a => a !== id) : [...prev, id]
      );
    }
  };

  const deleteCatalog = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCatalogs(prev => prev.filter(c => c.id !== id));
    if (selectedCatalogId === id) {
      setOriginalImage(null);
      setSamples([]);
      setSelectedCatalogId(null);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ 
    onDrop, 
    accept: { 'image/*': [] },
    multiple: false 
  } as any);

  const handleGenerate = async () => {
    if (!selectedPrimary) return;
    
    const primary = getColorById(selectedPrimary);
    const accents = selectedAccents.map(id => getColorById(id)).filter(Boolean) as (FabricSample | CustomColor)[];
    
    if (!primary) return;
    
    setIsGenerating(true);
    setError(null);
    try {
      const url = await generateScene(primary, accents, selectedStyle);
      setGeneratedImageUrl(url);
    } catch (err: any) {
      console.error(err);
      if (err.message?.includes('403') || err.message?.includes('permission')) {
        setError("تم رفض الوصول إلى API. قد تحتاج إلى اختيار مفتاح API مدفوع لتوليد الصور.");
        setHasApiKey(false);
      } else {
        setError("فشل توليد المشهد. يرجى المحاولة مرة أخرى.");
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = useCallback(() => {
    if (!generatedImageUrl) return;
    
    const link = document.createElement('a');
    link.href = generatedImageUrl;
    link.download = `majlis-design-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [generatedImageUrl]);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-black/5 bg-white/50 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-luxury-ink rounded-full flex items-center justify-center">
              <Sparkles className="text-luxury-gold w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Fabric Genesis</h1>
              <p className="text-[10px] uppercase tracking-widest text-black/40 font-medium">تخيل التصميم الداخلي بالذكاء الاصطناعي</p>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
            {!hasApiKey && (
              <button 
                onClick={handleOpenKeySelector}
                className="text-xs font-bold text-red-500 bg-red-50 px-3 py-1.5 rounded-full flex items-center gap-2 hover:bg-red-100 transition-colors"
              >
                <Key className="w-3 h-3" />
                اختر مفتاح API
              </button>
            )}
            {originalImage && (
              <button 
                onClick={() => setShowCatalogManager(true)}
                className="text-sm font-medium text-black/60 hover:text-black flex items-center gap-2 transition-colors"
              >
                <Library className="w-4 h-4" />
                تبديل الكتالوج
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Upload & Samples */}
        <div className="lg:col-span-5 space-y-8">
          {!originalImage || showCatalogManager ? (
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="space-y-6"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">مكتبة الكتالوجات</h2>
                {catalogs.length > 0 && (
                  <button 
                    onClick={() => setShowCatalogManager(false)}
                    className="text-xs font-bold text-luxury-gold uppercase tracking-widest"
                  >
                    إلغاء
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4">
                {/* Upload New */}
                <div 
                  {...getRootProps()} 
                  className={cn(
                    "border-2 border-dashed rounded-3xl flex flex-col items-center justify-center p-8 transition-all cursor-pointer min-h-[160px]",
                    isDragActive ? "border-luxury-gold bg-luxury-gold/5" : "border-black/10 hover:border-black/20 bg-white"
                  )}
                >
                  <input {...getInputProps()} />
                  {isAnalyzing ? (
                    <div className="flex flex-col items-center gap-3">
                      <Loader2 className="w-8 h-8 text-luxury-gold animate-spin" />
                      <p className="text-sm font-medium text-luxury-gold">جاري تحليل الكتالوج الجديد...</p>
                    </div>
                  ) : (
                    <>
                      <div className="w-12 h-12 bg-luxury-paper rounded-full flex items-center justify-center mb-3">
                        <Plus className="w-6 h-6 text-black/40" />
                      </div>
                      <h3 className="text-sm font-bold uppercase tracking-widest">إضافة كتالوج جديد</h3>
                    </>
                  )}
                </div>

                {/* Saved Catalogs */}
                <div className="grid grid-cols-2 gap-4">
                  {catalogs.length === 0 && !isAnalyzing && (
                    <div className="col-span-2 py-12 text-center border-2 border-dashed border-black/5 rounded-3xl">
                      <Library className="w-8 h-8 text-black/10 mx-auto mb-3" />
                      <p className="text-xs font-medium text-black/20">لا توجد كتالوجات محفوظة حالياً</p>
                    </div>
                  )}
                  {catalogs.map((catalog) => (
                    <div 
                      key={catalog.id}
                      onClick={() => selectCatalog(catalog)}
                      className={cn(
                        "group relative rounded-2xl overflow-hidden aspect-video cursor-pointer border-2 transition-all",
                        selectedCatalogId === catalog.id ? "border-luxury-gold ring-4 ring-luxury-gold/10" : "border-transparent hover:border-black/10"
                      )}
                    >
                      <img 
                        src={catalog.imageUrl} 
                        alt={catalog.name} 
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex flex-col justify-end p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-white text-[10px] font-bold uppercase tracking-wider truncate max-w-[100px]">{catalog.name}</span>
                          <button 
                            onClick={(e) => deleteCatalog(catalog.id, e)}
                            className="p-1.5 bg-red-500/20 hover:bg-red-500 text-white rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <span className="text-white/40 text-[8px]">{catalog.samples.length} عينة</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          ) : (
            <div className="space-y-8">
              {/* Original Preview */}
              <div className="relative rounded-2xl overflow-hidden bg-black/5 aspect-video group">
                <img 
                  src={originalImage} 
                  alt="Original Catalog" 
                  className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent flex items-end p-6">
                  <span className="text-white text-xs font-medium uppercase tracking-widest">الكتالوج الأصلي</span>
                </div>
              </div>

              {/* Samples Grid */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold uppercase tracking-widest text-black/60">العينات المستخرجة</h2>
                  {isAnalyzing && (
                    <div className="flex items-center gap-2 text-luxury-gold text-xs font-medium animate-pulse">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      جاري تحليل الأنسجة...
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
                  <AnimatePresence mode="popLayout">
                    {samples.map((sample) => (
                      <motion.button
                        key={sample.id}
                        layout
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        onClick={() => toggleSelection(sample.id)}
                        className={cn(
                          "relative aspect-square rounded-full overflow-hidden border-2 transition-all shadow-sm hover:scale-105",
                          selectedPrimary === sample.id ? "border-luxury-gold ring-4 ring-luxury-gold/20" : 
                          selectedAccents.includes(sample.id) ? "border-blue-500 ring-4 ring-blue-500/20" : "border-black/5"
                        )}
                        title={`${sample.texture} - ${sample.color}`}
                      >
                        <div 
                          className="w-full h-full" 
                          style={{ backgroundColor: sample.hex }}
                        />
                        <div className="absolute inset-0 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity bg-black/40 gap-1.5 p-1">
                           <span 
                             className="w-2 h-2 rounded-full border border-white/40 shrink-0 shadow-sm" 
                             style={{ backgroundColor: sample.hex }}
                           />
                           <span className="text-[8px] text-white font-bold uppercase drop-shadow-md truncate">{sample.texture}</span>
                        </div>
                        {selectedPrimary === sample.id && (
                          <div className="absolute inset-0 bg-luxury-gold/20 flex items-center justify-center">
                            <div className="bg-luxury-gold text-white text-[8px] font-bold px-1.5 py-0.5 rounded uppercase">الأساسي</div>
                          </div>
                        )}
                        {selectedAccents.includes(sample.id) && (
                          <div className="absolute inset-0 bg-blue-500/20 flex items-center justify-center">
                            <div className="bg-blue-500 text-white text-[8px] font-bold px-1.5 py-0.5 rounded uppercase">تكحيلة</div>
                          </div>
                        )}
                      </motion.button>
                    ))}
                  </AnimatePresence>
                </div>
                
                {/* Custom Palette */}
                <div className="space-y-4 pt-4 border-t border-black/5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold uppercase tracking-widest text-black/60">لوحة ألوان مخصصة</h2>
                    <div className="relative">
                      <input 
                        type="color" 
                        onChange={(e) => addCustomColor(e.target.value)}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      />
                      <button className="flex items-center gap-2 text-luxury-gold text-xs font-bold hover:opacity-80 transition-opacity">
                        <Palette className="w-3 h-3" />
                        إضافة لون
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    {customColors.map(color => (
                      <div key={color.id} className="relative group">
                        <button
                          onClick={() => toggleSelection(color.id)}
                          className={cn(
                            "w-10 h-10 rounded-full border-2 transition-all shadow-sm hover:scale-110",
                            selectedPrimary === color.id ? "border-luxury-gold ring-4 ring-luxury-gold/20" : 
                            selectedAccents.includes(color.id) ? "border-blue-500 ring-4 ring-blue-500/20" : "border-black/5"
                          )}
                          style={{ backgroundColor: color.hex }}
                          title={color.name}
                        />
                        <button 
                          onClick={() => removeCustomColor(color.id)}
                          className="absolute -top-1 -right-1 bg-red-500 text-white p-0.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow-sm"
                        >
                          <Trash2 className="w-2 h-2" />
                        </button>
                      </div>
                    ))}
                    {customColors.length === 0 && (
                      <p className="text-[10px] text-black/20 italic">استخدم أداة اختيار الألوان لإضافة ألوان مخصصة للتصميم.</p>
                    )}
                  </div>
                </div>
                
                {samples.length > 0 && (
                  <p className="text-[10px] text-black/40 italic">
                    * انقر لاختيار القماش الأساسي، ثم انقر على عينات أخرى لإضافة التكحيلات.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Configuration & Result */}
        <div className="lg:col-span-7 space-y-8">
          <div className="bg-white rounded-3xl p-8 border border-black/5 shadow-sm space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Style Selection */}
              <div className="space-y-4">
                <label className="text-xs font-bold uppercase tracking-widest text-black/40">طراز التصميم</label>
                <div className="space-y-2">
                  {STYLES.map((style) => (
                    <button
                      key={style}
                      onClick={() => setSelectedStyle(style)}
                      className={cn(
                        "w-full text-right px-4 py-3 rounded-xl text-sm font-medium transition-all flex items-center justify-between",
                        selectedStyle === style ? "bg-luxury-ink text-white" : "bg-luxury-paper text-black/60 hover:bg-black/5"
                      )}
                    >
                      {style}
                      {selectedStyle === style && <ChevronRight className="w-4 h-4 text-luxury-gold rotate-180" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Selection Summary */}
              <div className="space-y-6">
                <label className="text-xs font-bold uppercase tracking-widest text-black/40">الإعدادات المختارة</label>
                <div className="space-y-4">
                  <div className="flex items-center gap-4 p-4 rounded-2xl bg-luxury-paper/50 border border-black/5">
                    <div className={cn(
                      "w-12 h-12 rounded-lg flex items-center justify-center border border-black/5 shadow-inner",
                      selectedPrimary ? "bg-white" : "bg-black/5 border-2 border-dashed border-black/10"
                    )}>
                      {selectedPrimary ? (
                        <div 
                          className="w-full h-full rounded-lg" 
                          style={{ backgroundColor: getColorById(selectedPrimary)?.hex }}
                        />
                      ) : <ImageIcon className="w-5 h-5 text-black/20" />}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-black/40 uppercase tracking-tighter">
                        {selectedStyle === 'جلسة أرضية' ? "قماش الأرضية" : "القماش الأساسي"}
                      </p>
                      <p className="text-sm font-medium flex items-center gap-2">
                        {selectedPrimary ? (
                          <>
                            <span 
                              className="w-3 h-3 rounded-full border border-black/10 shadow-sm" 
                              style={{ backgroundColor: getColorById(selectedPrimary)?.hex }}
                            />
                            {getColorById(selectedPrimary)?.name || (getColorById(selectedPrimary) as FabricSample)?.texture} 
                            <span className="text-black/40 mr-2 font-normal">
                              ({getColorById(selectedPrimary)?.hex})
                            </span>
                          </>
                        ) : "لم يتم الاختيار"}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-bold text-black/40 uppercase tracking-tighter px-1">التكحيلات المختارة ({selectedAccents.length})</p>
                    <div className="flex flex-wrap gap-2">
                      {selectedAccents.map(id => (
                        <div key={id} className="flex items-center gap-2 p-2 rounded-xl bg-luxury-paper/50 border border-black/5">
                          <div 
                            className="w-6 h-6 rounded-md border border-black/10 shadow-sm" 
                            style={{ backgroundColor: getColorById(id)?.hex }}
                          />
                          <span className="text-[10px] font-medium truncate max-w-[60px]">
                            {getColorById(id)?.name || (getColorById(id) as FabricSample)?.texture}
                          </span>
                          <button onClick={() => toggleSelection(id)} className="text-black/20 hover:text-red-500">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                      {selectedAccents.length === 0 && (
                        <div className="w-full p-4 rounded-2xl bg-black/5 border border-dashed border-black/10 flex items-center justify-center">
                          <p className="text-[10px] text-black/20 font-medium">لم يتم اختيار تكحيلات</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  disabled={!selectedPrimary || isGenerating}
                  onClick={handleGenerate}
                  className={cn(
                    "w-full py-4 rounded-2xl font-bold uppercase tracking-widest text-sm transition-all flex items-center justify-center gap-2",
                    !selectedPrimary || isGenerating 
                      ? "bg-black/5 text-black/20 cursor-not-allowed" 
                      : "bg-luxury-gold text-white hover:bg-luxury-gold/90 shadow-lg shadow-luxury-gold/20"
                  )}
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      جاري تخيل المشهد...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5" />
                      توليد التصوير الواقعي
                    </>
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-4 bg-red-50 text-red-600 rounded-2xl text-sm font-medium border border-red-100">
                {error}
              </div>
            )}

            {/* Result Area */}
            <div className="pt-8 border-t border-black/5">
              <div className={cn(
                "relative rounded-3xl overflow-hidden bg-luxury-paper aspect-[16/9] flex items-center justify-center border border-black/5",
                !generatedImageUrl && "animate-pulse"
              )}>
                {generatedImageUrl ? (
                  <>
                    <motion.img 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      src={generatedImageUrl} 
                      alt="Generated Scene" 
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-4 right-4 flex gap-2">
                      <button
                        onClick={handleDownload}
                        className="bg-white/90 backdrop-blur-md text-luxury-ink p-2.5 rounded-full shadow-xl hover:bg-white transition-all group"
                        title="تحميل الصورة"
                      >
                        <Download className="w-5 h-5 group-hover:scale-110 transition-transform" />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="text-center space-y-2">
                    <ImageIcon className="w-12 h-12 text-black/10 mx-auto" />
                    <p className="text-sm font-medium text-black/20">سيظهر التصوير الواقعي هنا</p>
                  </div>
                )}
                
                {isGenerating && (
                  <div className="absolute inset-0 bg-white/60 backdrop-blur-sm flex flex-col items-center justify-center">
                    <Loader2 className="w-10 h-10 text-luxury-gold animate-spin mb-4" />
                    <p className="text-lg font-serif italic text-luxury-ink">جاري ابتكار مساحتك الفاخرة...</p>
                    <p className="text-xs text-black/40 mt-2">قد يستغرق ذلك من 20 إلى 40 ثانية</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="p-8 text-center text-[10px] uppercase tracking-[0.2em] text-black/30 font-bold">
        مدعوم بواسطة محرك Gemini 3.1 و Fabric Genesis
      </footer>
    </div>
  );
}
