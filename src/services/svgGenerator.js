/**
 * SVG Mind Map Generator - Refactored for Frontend Rendering
 * 
 * This module generates SVG strings that are rendered by the browser (not server-side PNG).
 * Browser rendering ensures Chinese fonts work correctly.
 */

// Bilingual labels
const labels = {
  English: {
    structure: 'Structure',
    wirelessPack: 'Wireless Pack',
    systemModel: 'System Model',
    channelModel: 'Channel Model',
    simulation: 'Simulation',
    mimo: 'MIMO',
    wave: 'Waveform',
    freq: 'Frequency',
    section: 'Section'
  },
  Chinese: {
    structure: '论文结构',
    wirelessPack: '无线通信领域包',
    systemModel: '系统模型',
    channelModel: '信道模型',
    simulation: '仿真参数',
    mimo: 'MIMO配置',
    wave: '波形',
    freq: '载波频率',
    section: '章节'
  }
};

/**
 * Generates an SVG MindMap from the parsed paper structure.
 * @param {Object} paperData - The full paper object from analysis result
 * @param {string} language - Target language ('English' or 'Chinese')
 * @returns {string} - The generated SVG string (for browser rendering)
 */
function generateMindMapSVG(paperData, language = 'English') {
  const L = labels[language] || labels.English;
  
  // Helper to clean and truncate text
  const clean = (str) => {
    if (!str) return 'N/A';
    const s = str.toString().replace(/\s+/g, ' ').trim();
    return s.length > 25 ? s.substring(0, 25) + '...' : s;
  };

  // Helper to escape XML special characters
  const escapeXml = (str) => {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  };

  const domain = paperData.DomainElements || {};
  
  // Build tree data
  const treeData = {
    id: 'root',
    label: clean(paperData.PaperMeta?.title || 'Paper Title'),
    type: 'root',
    children: [
      {
        id: 'structure',
        label: L.structure,
        type: 'branch',
        children: (paperData.Sections || []).slice(0, 5).map((s, i) => ({
          id: `sec-${i}`,
          label: clean(s.title || `${L.section} ${i+1}`),
          type: 'leaf'
        }))
      },
      {
        id: 'domain',
        label: L.wirelessPack,
        type: 'branch',
        children: [
          { 
            id: 'sys', 
            label: L.systemModel,
            type: 'subbranch',
            children: [
              { id: 'mimo', label: `${L.mimo}: ${clean(domain.SystemModel?.mimoConfig)}`, type: 'leaf' },
              { id: 'wave', label: `${L.wave}: ${clean(domain.SystemModel?.waveform)}`, type: 'leaf' }
            ]
          },
          { 
            id: 'chan', 
            label: L.channelModel,
            type: 'subbranch',
            children: [
              { id: 'chtype', label: clean(domain.ChannelModel?.type), type: 'leaf' }
            ]
          },
          { 
            id: 'sim', 
            label: L.simulation,
            type: 'subbranch',
            children: [
              { id: 'freq', label: `${L.freq}: ${clean(domain.SimulationParams?.carrierFrequency?.value || '?')}`, type: 'leaf' }
            ]
          }
        ]
      }
    ]
  };

  // Layout constants
  const NODE_WIDTH = 180;
  const NODE_HEIGHT = 36;
  const H_GAP = 60;
  const V_GAP = 16;
  
  // Calculate positions using DFS
  let currentY = 40;
  
  function calculatePositions(node, depth) {
    node.x = 40 + depth * (NODE_WIDTH + H_GAP);
    
    if (!node.children || node.children.length === 0) {
      node.y = currentY;
      currentY += NODE_HEIGHT + V_GAP;
      node.height = NODE_HEIGHT + V_GAP;
    } else {
      node.children.forEach(child => calculatePositions(child, depth + 1));
      const firstChild = node.children[0];
      const lastChild = node.children[node.children.length - 1];
      node.y = (firstChild.y + lastChild.y) / 2;
      node.height = node.children.reduce((sum, c) => sum + c.height, 0);
    }
  }

  calculatePositions(treeData, 0);

  const totalHeight = currentY + 40;
  const totalWidth = 40 + 4 * (NODE_WIDTH + H_GAP) + 40;

  // Generate SVG - designed for browser rendering
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${totalHeight}" 
    style="background:#0A0F1C; font-family: system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;">
  <defs>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="2" result="blur"/>
      <feComposite in="SourceGraphic" in2="blur" operator="over"/>
    </filter>
    <linearGradient id="grad-cyan" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#00F0FF;stop-opacity:0.8"/>
      <stop offset="100%" style="stop-color:#00A8B8;stop-opacity:0.8"/>
    </linearGradient>
    <linearGradient id="grad-purple" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#FF00FF;stop-opacity:0.8"/>
      <stop offset="100%" style="stop-color:#8B008B;stop-opacity:0.8"/>
    </linearGradient>
  </defs>`;

  // Draw edges
  function drawEdges(node) {
    let output = '';
    if (node.children) {
      node.children.forEach(child => {
        const x1 = node.x + NODE_WIDTH;
        const y1 = node.y + NODE_HEIGHT / 2;
        const x2 = child.x;
        const y2 = child.y + NODE_HEIGHT / 2;
        const cx = (x1 + x2) / 2;
        output += `<path d="M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}" 
          stroke="#7000FF" stroke-width="2" fill="none" opacity="0.5"/>`;
        output += drawEdges(child);
      });
    }
    return output;
  }
  svg += drawEdges(treeData);

  // Draw nodes
  function drawNodes(node) {
    let output = '';
    let stroke = '#00F0FF';
    if (node.type === 'branch') stroke = '#FF00FF';
    if (node.type === 'subbranch') stroke = '#7000FF';
    if (node.type === 'leaf') stroke = '#00F0FF';

    output += `<g transform="translate(${node.x},${node.y})">
      <rect width="${NODE_WIDTH}" height="${NODE_HEIGHT}" rx="6" 
        fill="#131A2D" stroke="${stroke}" stroke-width="1.5" filter="url(#glow)"/>
      <text x="${NODE_WIDTH/2}" y="${NODE_HEIGHT/2 + 4}" 
        text-anchor="middle" fill="#E2E8F0" font-size="11" font-weight="500">
        ${escapeXml(node.label)}
      </text>
    </g>`;

    if (node.children) {
      node.children.forEach(child => output += drawNodes(child));
    }
    return output;
  }
  svg += drawNodes(treeData);
  svg += '</svg>';

  return svg;
}

/**
 * PNG generation is removed - browser renders SVG directly with proper fonts.
 * This function is kept for API compatibility but just returns the SVG as a data URI.
 */
async function generateMindMapPNG(paperData, language = 'English') {
  // Instead of server-side PNG, return null - frontend will use SVG directly
  // This avoids the Chinese font rendering issue with librsvg
  return null;
}

export { generateMindMapSVG, generateMindMapPNG };
