const { createApp, ref, computed, nextTick } = Vue;

const i18n = {
  English: {
    sidebar: {
      upload: 'Upload',
      overview: 'Overview',
      mindmap: 'Mind Map',
      review: 'Review',
      recovery: 'Matrix Recovery'  
    },
    uploadTitle: 'Upload Paper',
    uploadDesc: 'Drag & drop your PDF here or click to browse',
    selectFile: 'Select File',
    analyzing: 'Analyzing...',
    startAnalysis: 'Start Analysis',
    abstract: 'Abstract',
    overview: 'Paper Overview'
  },
  Chinese: {
    sidebar: {
      upload: '上传论文',
      overview: '概览',
      mindmap: '思维导图',
      review: '虚拟评审',
      recovery: '矩阵恢复' 
    },
    uploadTitle: '上传论文 / Upload Paper',
    uploadDesc: '拖拽 PDF 到此处或点击选择',
    selectFile: '选择文件',
    analyzing: '分析中...',
    startAnalysis: '开始分析',
    abstract: '摘要',
    overview: '论文概览'
  }
};


createApp({
 setup() {
  // ===== Core app state (paper assistant) =====
  const language = ref('English'); // Default
  const activeTab = ref('upload');
  const selectedFile = ref(null);
  const isAnalyzing = ref(false);
  const analysisResult = ref(null);
  const loadLogs = ref([]);
  const isDragging = ref(false);

  // ===== Recovery page state =====
  const isRecoveryDragging = ref(false);
  const recoveryMode = ref('sample'); // sample / scenario
  const recoveryFiles = ref([]);
  const recoveryJobs = ref([]);
  const showRecoveryResult = ref(false);

  const recoveryFile = ref(null); // keep for compatibility
  const recoveryRatio = ref('0.3');
  const recoveryMethod = ref('baseline'); // baseline / model
  const isRecovering = ref(false);
  const recoveryResult = ref(null);
  const recoveryNotice = ref('');

      const t = (key) => {
      const dict = i18n[language.value];
      if (key.includes('.')) {
        const [k1, k2] = key.split('.');
        return dict[k1]?.[k2] || key;
      }
      return dict[key] || key;
    };

   const tabs = [
  { id: 'upload', icon: 'ph-upload-simple', emoji: '📂', labelKey: 'sidebar.upload' },
  { id: 'overview', icon: 'ph-article', emoji: '📊', labelKey: 'sidebar.overview' },
  { id: 'mindmap', icon: 'ph-tree-structure', emoji: '🧠', labelKey: 'sidebar.mindmap' },
  { id: 'review', icon: 'ph-gavel', emoji: '⚖️', labelKey: 'sidebar.review' },
  { id: 'recovery', icon: 'ph-chart-line', emoji: '📈', labelKey: 'sidebar.recovery' }
];


    const hasAnalysisData = computed(() => !!analysisResult.value);
    
    const currentTabLabelKey = computed(() => {
      const tab = tabs.find(t => t.id === activeTab.value);
      return tab ? tab.labelKey : '';
    });

    const statusText = computed(() => {
      if (isAnalyzing.value) return language.value === 'Chinese' ? '正在处理...' : 'PROCESSING...';
      if (analysisResult.value) return language.value === 'Chinese' ? '系统就绪' : 'SYSTEM READY';
      return language.value === 'Chinese' ? '等待输入' : 'AWAITING INPUT';
    });

    const setLanguage = (lang) => {
      language.value = lang;
    };

    const triggerFileInput = () => document.getElementById('pdfInput').click();
const triggerRecoveryFileInput = () => {
  const el = document.getElementById('npyInput');
  if (el) el.click();
};


const triggerRecoveryFolderInput = () => {
  const el = document.getElementById('npyFolderInput');
  if (el) el.click();
};


    const handleFileSelect = (event) => {
      const file = event.target.files[0];
      if (file && file.type === 'application/pdf') {
        selectedFile.value = file;
      } else {
        alert('Please upload a PDF file');
      }
    };

const handleRecoveryFile = (event) => {
  handleRecoveryFiles(event.target.files);
};


const handleRecoveryFolder = (event) => {
  handleRecoveryFiles(event.target.files);
};

const handleRecoveryFiles = (fileList) => {
  const arr = Array.from(fileList || []);
  const npys = arr.filter(f => f.name.toLowerCase().endsWith('.npy'));
  if (!npys.length) {
    alert('No .npy files found');
    return;
  }
  recoveryFiles.value = npys;
  recoveryFile.value = npys[0]; // 兼容旧逻辑（首个文件）
  recoveryJobs.value = [];
  recoveryResult.value = null;
  showRecoveryResult.value = false;
};

    const handleDrop = (event) => {
      isDragging.value = false;
      const file = event.dataTransfer.files[0];
      if (file && file.type === 'application/pdf') {
        selectedFile.value = file;
      }
    };

const handleRecoveryDrop = (event) => {
  isRecoveryDragging.value = false;
  handleRecoveryFiles(event.dataTransfer.files);
};

    const addLog = (msg) => {
      loadLogs.value.push({
        time: new Date().toLocaleTimeString(),
        msg
      });
      nextTick(() => {
        const el = document.querySelector('.terminal-log');
        if (el) el.scrollTop = el.scrollHeight;
      });
    };

    const startAnalysis = async () => {
      if (!selectedFile.value) return;

      isAnalyzing.value = true;
      loadLogs.value = [];
      addLog('Initiating upload sequence...');
      
      try {
        const formData = new FormData();
        formData.append('file', selectedFile.value);
        formData.append('language', language.value); // Pass language

        addLog(`Sending request to backend (Target: ${language.value})...`);

        const response = await fetch('/api/analyze', {
          method: 'POST',
          body: formData
        });

        addLog('Response received. Parsing JSON...');
        const result = await response.json();

        // Handle Domain Check Warning (not a wireless paper)
        if (result.warning && !result.success) {
          addLog(`⚠️ DOMAIN CHECK FAILED`);
          addLog(`Reason: ${result.reason || 'Not a Wireless Communications paper'}`);
          addLog(`File: ${result.filename}`);
          addLog('---');
          addLog('This system only supports Wireless Communications papers.');
          addLog('Please upload a relevant paper (e.g., MIMO, OFDM, 5G, etc.).');
          isAnalyzing.value = false;
          // Show non-blocking notification instead of alert
          const warningEl = document.createElement('div');
          warningEl.id = 'domain-warning';
          warningEl.innerHTML = `
            <div style="position:fixed; top:20px; left:50%; transform:translateX(-50%); 
                        background: linear-gradient(135deg, #ff6b35, #f7b801); 
                        color:#1a1a2e; padding:20px 30px; border-radius:12px; 
                        box-shadow: 0 8px 32px rgba(255,107,53,0.4); z-index:9999;
                        font-family: 'Inter', sans-serif; max-width:500px; text-align:center;">
              <div style="font-size:32px; margin-bottom:10px;">⚠️</div>
              <div style="font-weight:700; font-size:16px; margin-bottom:8px;">Domain Mismatch</div>
              <div style="font-size:14px; opacity:0.9; line-height:1.5;">${result.reason || 'This paper is not related to Wireless Communications.'}</div>
              <button onclick="this.parentElement.parentElement.remove()" 
                      style="margin-top:15px; background:#1a1a2e; color:#fff; border:none; 
                             padding:8px 20px; border-radius:6px; cursor:pointer; font-weight:600;">
                Got it
              </button>
            </div>
          `;
          document.body.appendChild(warningEl);
          // Auto-remove after 10 seconds
          setTimeout(() => {
            const el = document.getElementById('domain-warning');
            if (el) el.remove();
          }, 10000);
          return; // Stop analysis
        }

        if (result.partialErrors) {
          if (result.partialErrors.parse) addLog(`WARN: Parse error - ${result.partialErrors.parse}`);
          if (result.partialErrors.review) addLog(`WARN: Review error - ${result.partialErrors.review}`);
        }

        if (!response.ok || !result.success) {
          throw new Error(result.error || result.details || 'Analysis failed');
        }

        if (!result.paper || result.paper.error) {
           throw new Error('Critical: Failed to parse paper content');
        }

        addLog('Analysis complete. Rendering dashboard...');
        analysisResult.value = result;
        localStorage.setItem('analysisResult', JSON.stringify(result));
        
        // Brief delay before switch
        setTimeout(() => {
          activeTab.value = 'overview';
          isAnalyzing.value = false;
        }, 1000);

      } catch (error) {
        console.error(error);
        addLog(`ERROR: ${error.message}`);
        isAnalyzing.value = false;
        alert(`Analysis Failed: ${error.message}`);
      }
    };

const runRecovery = async () => {
  if (!recoveryFiles.value.length) {
    alert('Please select/drop .npy files first');
    return;
  }

  isRecovering.value = true;
  recoveryJobs.value = [];
  recoveryResult.value = null;
  showRecoveryResult.value = true;
  recoveryNotice.value = '';

  try {
    if (recoveryMode.value === 'sample') {
      // sample: can run all selected files one by one
      for (const f of recoveryFiles.value) {
        const fd = new FormData();
        fd.append('file', f);
        fd.append('ratio', recoveryRatio.value);
        fd.append('method', recoveryMethod.value);
        fd.append('mode', 'sample');

        const resp = await fetch('/api/recovery/run', {
          method: 'POST',
          body: fd
        });

        const data = await resp.json();
        if (!resp.ok || !data.success) {
          recoveryJobs.value.push({ name: f.name, error: data.error || 'Recovery failed' });
        } else {
          recoveryJobs.value.push({ name: f.name, ...data });
        }
      }

      const firstOk = recoveryJobs.value.find(j => !j.error);
if (firstOk) {
  recoveryResult.value = firstOk; // 多文件时显示第一个成功结果
}

      if (recoveryJobs.value.some(j => !j.error)) {
  recoveryNotice.value = 'Sample result loaded.';
}


    } else {
      // scenario: single request (backend returns scenario summary)
      // use first selected file as scenario trigger
      const f = recoveryFiles.value[0];
      const fd = new FormData();
      fd.append('file', f);
      fd.append('ratio', recoveryRatio.value);
      fd.append('method', recoveryMethod.value);
      fd.append('mode', 'scenario');

      const resp = await fetch('/api/recovery/run', {
        method: 'POST',
        body: fd
      });

      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Scenario recovery failed');
      }

      recoveryResult.value = data;
      recoveryJobs.value.push({ name: f.name, ...data });
if (recoveryMethod.value === 'model') {
  recoveryNotice.value = 'Model scenario result loaded. Compare with baseline for fairness.';
} else {
  recoveryNotice.value = 'Baseline scenario result loaded. You can switch to model for comparison.';
}

    }
} catch (e) {
  recoveryNotice.value = `Recovery failed: ${e.message}`;
  alert(`Recovery failed: ${e.message}`);
} finally {
    isRecovering.value = false;
  }
};

    const getDomain = (category) => {
      const domainElements = analysisResult.value?.paper?.DomainElements;
      if (!domainElements) return category === 'completenessScore' ? 0 : {};
      
      // Support direct access to completenessScore
      if (category === 'completenessScore') {
        return domainElements.completenessScore || 0;
      }
      
      return domainElements[category] || {};
    };
    
    // Export Domain Package as JSON file
    const exportDomainPackage = () => {
      const domainElements = analysisResult.value?.paper?.DomainElements;
      if (!domainElements) {
        alert('No domain package to export. Please run an analysis first.');
        return;
      }
      
      const title = analysisResult.value?.paper?.PaperMeta?.title || 'paper';
      const safeTitle = title.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
      const filename = `domain-package-${safeTitle}.json`;
      
      const exportData = {
        exportedAt: new Date().toISOString(),
        paperTitle: title,
        domainPackage: domainElements.DomainPackage || domainElements
      };
      
      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      
      console.log('Exported Domain Package:', filename);
    };
    
    // Load from LocalStorage
    
    const getRecommendationClass = (rec) => {
      if (!rec) return '';
      if (rec.includes('Accept')) return 'Accept';
      if (rec.includes('Reject')) return 'Reject';
      return 'Minor';
    };

    // Watch for tab change to render mindmap
    Vue.watch(activeTab, (newTab) => {
      if (newTab === 'mindmap' && analysisResult.value) {
        // Use nextTick + retry to ensure DOM is ready
        Vue.nextTick(() => {
          let retries = 0;
          const maxRetries = 10;
          const tryRender = () => {
            const container = document.getElementById('mindmap-container');
            if (container) {
              console.log('Container found, rendering MindMap');
              renderMindMap();
            } else if (retries < maxRetries) {
              retries++;
              console.log(`Container not found, retry ${retries}/${maxRetries}`);
              setTimeout(tryRender, 100);
            } else {
              console.error('MindMap container not found after max retries');
            }
          };
          tryRender();
        });
      }
    });

    const saved = localStorage.getItem('analysisResult');
    if (saved) {
      try {
        analysisResult.value = JSON.parse(saved);
        addLog('Restored previous analysis from local storage');
      } catch (e) { localStorage.removeItem('analysisResult'); }
    }

    // Simple PNG-only Mind Map renderer
    const renderMindMap = () => {
      const container = document.getElementById('mindmap-container');
      if (!container) {
        console.error('MindMap container not found');
        return;
      }
      
      let url = analysisResult.value?.mindMapUrl;
      const svgContent = analysisResult.value?.mindMapSVG;

      // Prepare Source URL
      let finalSrc = '';
      
      // 1. Try URL (PNG or SVG file)
      if (url) {
        finalSrc = url.startsWith('data:') ? url : url + '?t=' + Date.now();
      } 
      // 2. Fallback to Data URI from SVG content
      else if (svgContent) {
         try {
           const base64 = btoa(unescape(encodeURIComponent(svgContent)));
           finalSrc = `data:image/svg+xml;base64,${base64}`;
         } catch(e) { console.error('Data URI gen failed', e); }
      }

      // Render
      if (finalSrc) {
        console.log('Rendering MindMap in Iframe:', finalSrc.substring(0, 50));
        container.innerHTML = `
          <iframe 
            src="${finalSrc}" 
            style="width:100%; height:100%; border:none; background: #0A0F1C; display:block;"
            title="Mind Map Visualization"
          ></iframe>
        `;
        return;
      }

      // 3. Error State
      const debugInfo = JSON.stringify(Object.keys(analysisResult.value || {}));
      container.innerHTML = `
        <div style="padding:60px; text-align:center; color:#666">
          <div style="font-size:48px; margin-bottom:20px">🗺️</div>
          <h3 style="color:#fff; margin-bottom:10px">Mind Map Not Available</h3>
          <p>Debug keys: ${debugInfo}</p>
          <p>Please run a <strong>new analysis</strong>.</p>
        </div>
      `;
    };
    
    const resetCamera = () => {
      // No-op for static image
    };

    return {
      activeTab,
      tabs,
      t,
      language,
      setLanguage,
      selectedFile,
      isAnalyzing,
      handleFileSelect,
      handleDrop,
      triggerFileInput,
      startAnalysis,
      analysisResult,
      loadLogs,
      hasAnalysisData,
      currentTabLabelKey,
      statusText,
      getDomain,
      getRecommendationClass,
      resetCamera,
      exportDomainPackage,
      isDragging,
      recoveryFile,
      recoveryRatio,
      recoveryMethod,
      recoveryMode,
      isRecovering,
      recoveryResult,
      recoveryNotice,
      handleRecoveryFile,
      runRecovery,
      triggerRecoveryFileInput,
      isRecoveryDragging,
      handleRecoveryDrop,
      triggerRecoveryFolderInput,
      handleRecoveryFolder,
      handleRecoveryFiles,
      recoveryFiles,
      recoveryJobs,
      showRecoveryResult,
    };
  }
}).mount('#app');
