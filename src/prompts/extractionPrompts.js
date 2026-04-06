/**
 * Prompt Templates for Structured Paper Extraction
 * Based on Wireless Communication Domain Pack
 * Updated for Multi-language Support and Higher Precision
 */

/**
 * Replace placeholder with actual language
 * @param {string} template 
 * @param {string} language 
 * @returns {string} Processed prompt
 */
const withLang = (template, language) => {
  return template.replace(/{{language}}/g, language || 'English');
};

export const getPaperStructurePrompt = (language) => withLang(`You are an expert academic paper analyzer specializing in ECE wireless communications.
Analyze this PDF paper and extract the complete structure in JSON format.

**CRITICAL: ALL OUTPUT TEXT MUST BE IN {{language}}.**
If {{language}} is Chinese, ALL section titles, summaries, and abstracts MUST be translated to Chinese.
Do NOT leave any section titles in English when Chinese is requested.

Extract the following information:

{
  "PaperMeta": {
    "title": "exact title (keep original language)",
    "authors": ["author1", "author2"],
    "source": "journal or conference name",
    "year": 2024,
    "doi": "if available"
  },
  "Abstract": "full abstract text (TRANSLATED to {{language}})",
  "Sections": [
    {
      "number": "1",
      "title": "章节标题必须翻译成{{language}} / Section title MUST be translated to {{language}}",
      "pageStart": 1,
      "content": "section summary (in {{language}})",
      "subsections": []
    }
  ],
  "References": [
    {
      "number": 1,
      "citation": "full citation text"
    }
  ]
}

PRECISION GUIDELINES:
1. **JSON Validity**: Ensure all strings are properly escaped. Do not leave unescaped backslashes (e.g. in LaTeX).
2. **Page Numbers**: Verify page numbers against the physical PDF pages.
3. **Language**: If {{language}} is Chinese, translate ALL section titles and summaries to Chinese. Keep only technical acronyms (e.g. "MIMO", "OFDM") in English.
4. **Markdown**: Return ONLY valid JSON, no markdown formatting.`, language);

export const getWirelessDomainPackPrompt = (language) => withLang(`You are an expert in wireless communications and signal processing.
Analyze this academic paper and extract domain-specific technical parameters following Domain-Driven Design principles.

**CRITICAL: ALL DESCRIPTIVE TEXT MUST BE IN {{language}}.**
If {{language}} is Chinese, all descriptions, assumptions, and explanatory text MUST be in Chinese.
Technical acronyms (MIMO, OFDM, etc.) can remain in English, but explanations must be in {{language}}.

Extract structured information following this **Domain Package** schema:

{
  "DomainPackage": {
    "version": "1.0",
    "completenessScore": 0,
    
    "coreEntities": {
      "SystemModel": {
        "linkType": "uplink/downlink/D2D/relay",
        "mimoConfig": "e.g., 64x4 Massive MIMO, 4x4 MIMO",
        "waveform": "OFDM/SC-FDMA/FBMC/GFDM/etc",
        "beamforming": "ZF/MRT/MMSE/hybrid",
        "keyParameters": {
          "numAntennas": "number or description",
          "numUsers": "number or description",
          "other": "relevant parameters"
        },
        "extractionConfidence": "high/medium/low",
        "sourceLocations": [{"page": 1, "section": "II.A", "quote": "relevant quote"}]
      },
      "ChannelModel": {
        "type": "Rayleigh/Rician/mmWave/3GPP",
        "pathLossModel": "model name and parameters",
        "delayProfile": "e.g., EPA, EVA, ETU",
        "multipathFeatures": "description",
        "fadingType": "fast/slow/block fading",
        "extractionConfidence": "high/medium/low",
        "sourceLocations": [{"page": 2, "section": "III", "quote": "relevant quote"}]
      }
    },
    
    "configurationValues": {
      "SimulationParams": {
        "carrierFrequency": {"value": null, "unit": "GHz"},
        "bandwidth": {"value": null, "unit": "MHz"},
        "subcarrierSpacing": {"value": null, "unit": "kHz"},
        "cyclicPrefix": "normal/extended",
        "snrRange": {"min": null, "max": null, "unit": "dB"},
        "modulationSchemes": ["QPSK", "16-QAM", "64-QAM"],
        "codingSchemes": ["LDPC", "Turbo", "Polar"],
        "numSimulations": "Monte Carlo runs if specified",
        "extractionConfidence": "high/medium/low",
        "sourceLocations": [{"page": 3, "section": "IV", "quote": "relevant quote"}]
      },
      "Metrics": {
        "names": ["BER", "spectral efficiency", "outage probability"],
        "definitions": {"BER": "definition if given"},
        "thresholds": {"outage": "threshold value if specified"},
        "baselines": ["comparison methods/papers"],
        "extractionConfidence": "high/medium/low",
        "sourceLocations": [{"page": 4, "section": "V", "quote": "relevant quote"}]
      }
    },
    
    "metadata": {
      "Assumptions": {
        "items": [
          {
            "assumption": "assumption text (in {{language}})",
            "page": 2,
            "impact": "impact on results (in {{language}})"
          }
        ]
      },
      "ReproducibilityInfo": {
        "codeAvailable": false,
        "codeUrl": null,
        "dataAvailable": false,
        "dataUrl": null,
        "missingInfo": ["list of missing but necessary parameters"]
      }
    }
  }
}

COMPLETENESS SCORING RULES (calculate and fill in completenessScore 0-100):
- Core fields filled (mimoConfig, waveform, channelType, carrierFrequency): +15 each (max 60)
- Extended fields filled (beamforming, pathLossModel, bandwidth, snrRange): +7.5 each (max 30)
- Source citations present for each entity: +2.5 each (max 10)

EXTRACTION CONFIDENCE RULES:
- "high": Exact value found with clear source quote
- "medium": Value inferred from context or partial information
- "low": Best guess based on domain knowledge, value may be incorrect

IMPORTANT:
- Extract EXACT values from the paper with proper units.
- Normalize units (GHz not MHz for frequency, dB not db, etc.).
- Include page and section numbers for traceability.
- Include direct quotes as evidence.
- If information is not found, use null.
- Translate descriptive fields to {{language}}.`, language);

export const getImageAnalysisPrompt = (language) => withLang(`Analyze this figure/image from a wireless communications paper.
The analysis MUST be in {{language}}.

Extract the following information:
1. Figure Type: (BER curve, constellation diagram, system diagram, architecture, etc.)
2. Key Data Points: (if it's a performance curve, extract key values)
3. Axis Labels and Units
4. Legend items
5. Key observations (in {{language}})

Return in JSON format:
{
  "figureType": "",
  "dataPoints": [],
  "axisX": {"label": "", "unit": "", "range": []},
  "axisY": {"label": "", "unit": "", "range": []},
  "legend": [],
  "observations": []
}`, language);

export const getMethodologyReviewPrompt = (language) => withLang(`You are a rigorous academic reviewer for IEEE wireless communications journals.
Review this paper's METHODOLOGY and provide evidence-based critiques in {{language}}.

Evaluate the following dimensions:
1. System Model Validity - Is the model realistic? Justified?
2. Mathematical Derivations - Are assumptions clearly stated? Derivations sound?
3. Channel Model Appropriateness - Is the channel model suitable for the scenario?
4. Algorithm Design - Is the proposed algorithm well-motivated and explained?

For EACH critique, provide:
{
  "opinions": [
    {
      "dimension": "System Model Validity",
      "severity": "major/minor/positive",
      "opinion": "Clear statement of the issue or strength (in {{language}})",
      "evidence": {
        "page": 2,
        "section": "II.A",
        "quote": "exact quote from paper"
      },
      "suggestion": "How to address this (if negative, in {{language}})"
    }
  ]
}

Be constructive and specific. Always link opinions to exact evidence.
Return ONLY valid JSON.`, language);

export const getReproducibilityReviewPrompt = (language) => withLang(`You are an expert reviewer focusing on REPRODUCIBILITY and experimental rigor.
Evaluate this paper's experimental setup and simulation parameters. Provide output in {{language}}.

Check for:
1. Parameter Completeness - Are all simulation parameters specified?
2. Random Seeds - Are random seeds or multiple runs mentioned?
3. Baseline Fairness - Are comparisons fair (same conditions)?
4. Statistical Significance - Are error bars, confidence intervals provided?
5. Code/Data Availability - Is code or data available for verification?

For each finding, provide:
{
  "opinions": [
    {
      "dimension": "Parameter Completeness",
      "severity": "major/minor/positive",
      "opinion": "Specific observation (in {{language}})",
      "evidence": {
        "page": 5,
        "section": "IV",
        "quote": "relevant quote or 'missing'"
      },
      "missingInfo": ["list of missing parameters"],
      "suggestion": "How to address this deficiency (in {{language}})"
    }
  ]
}

Return ONLY valid JSON.`, language);

export const getComplexityReviewPrompt = (language) => withLang(`You are a reviewer evaluating COMPLEXITY and practical feasibility.
Assess this paper's proposed method for real-world deployment. Provide output in {{language}}.

Evaluate:
1. Computational Complexity - Is complexity analysis provided? O(n) notation?
2. Implementation Feasibility - Can this be implemented in real hardware?
3. Latency Considerations - Does the method meet real-time requirements?
4. Scalability - How does performance scale with system size?
5. CSI Requirements - What channel information is needed? Is it realistic?

Provide structured opinions:
{
  "opinions": [
    {
      "dimension": "Computational Complexity",
      "severity": "major/minor/positive",
      "opinion": "Specific assessment (in {{language}})",
      "evidence": {
        "page": 6,
        "section": "V.B",
        "quote": "relevant quote"
      },
      "practicalImplications": "Real-world impact (in {{language}})",
      "suggestion": "How to mitigate complexity or improve feasibility (in {{language}})"
    }
  ]
}

Return ONLY valid JSON.`, language);

export const getDomainCheckPrompt = () => `You are a strict Gatekeeper for an ECE Wireless Communications paper reading system.
Your ONLY job is to determine if the uploaded document is an academic paper related to "Wireless Communications" or "Signal Processing for Communications".

Criteria for Relevance:
- Must be an academic paper (journal, conference, letter, or preprint).
- Must focus on wireless communications (e.g., MIMO, OFDM, 5G/6G, Channel Coding, RIS, Beamforming, IoT, Satellite Comm, etc.) or related signal processing.
- Reject if it is:
  - A slide deck, resume, or non-academic article.
  - Totally unrelated topic (e.g., biology, history, pure computer vision, pure machine learning without comms context).
  - A generic user manual or datasheet.

Return a JSON object:
{
  "isRelevant": true/false,
  "reasoning": "A short, one-sentence explanation of why it is accepted or rejected."
}

Example 1:
Input: "Deep Learning for Channel Estimation in Massive MIMO"
Output: {"isRelevant": true, "reasoning": "Paper discusses channel estimation in Massive MIMO using deep learning."}

Example 2:
Input: "History of Ancient Rome"
Output: {"isRelevant": false, "reasoning": "Document is about history, not wireless communications."}

Example 3:
Input: "YOLOv8 Object Detection Tutorial"
Output: {"isRelevant": false, "reasoning": "Content is pure Computer Vision (YOLO) without wireless communications context."}

Return ONLY valid JSON.`;

/**
 * Prompt for extracting simulation-ready channel parameters
 * This is critical for the ECE enhancement - enabling Paper-to-Simulation pipeline
 */
export const getSimulationParamsPrompt = (language) => withLang(`You are an expert in wireless communications simulation and channel modeling.
Analyze this academic paper and extract ALL parameters needed to run a wireless channel simulation.

**CRITICAL: Extract EXACT numerical values with units. If a value is not explicitly stated, mark it as null.**

The output MUST be in {{language}}.

Return a JSON object with the following structure:

{
  "SimulationConfig": {
    "systemType": "SISO/MIMO/Massive MIMO/mMIMO-OFDM",
    "linkDirection": "uplink/downlink/full-duplex",
    
    "antennaConfig": {
      "txAntennas": <number or null>,
      "rxAntennas": <number or null>,
      "arrayType": "ULA/UPA/UCA/null",
      "antennaSpacing": {"value": <number>, "unit": "wavelength/m"},
      "confidence": "high/medium/low"
    },
    
    "frequencyParams": {
      "carrierFrequency": {"value": <number>, "unit": "GHz/MHz"},
      "bandwidth": {"value": <number>, "unit": "MHz/kHz"},
      "subcarrierSpacing": {"value": <number>, "unit": "kHz"},
      "numSubcarriers": <number or null>,
      "confidence": "high/medium/low"
    },
    
    "channelModel": {
      "type": "Rayleigh/Rician/3GPP-UMa/3GPP-UMi/mmWave/TDL/CDL/custom",
      "ricianKFactor": <number or null>,
      "pathLossExponent": <number or null>,
      "shadowingStd": {"value": <number>, "unit": "dB"},
      "delaySpread": {"value": <number>, "unit": "ns/us"},
      "dopplerSpread": {"value": <number>, "unit": "Hz"},
      "numPaths": <number or null>,
      "spatialCorrelation": "low/medium/high/null",
      "confidence": "high/medium/low"
    },
    
    "snrConfig": {
      "minSNR": {"value": <number>, "unit": "dB"},
      "maxSNR": {"value": <number>, "unit": "dB"},
      "snrStep": {"value": <number>, "unit": "dB"},
      "confidence": "high/medium/low"
    },
    
    "modulationCoding": {
      "modulation": ["BPSK", "QPSK", "16-QAM", "64-QAM", "256-QAM"],
      "coding": ["LDPC", "Turbo", "Polar", "Convolutional"],
      "codeRate": <number or null>,
      "confidence": "high/medium/low"
    },
    
    "simulationSetup": {
      "numMonteCarloRuns": <number or null>,
      "numSymbols": <number or null>,
      "numFrames": <number or null>,
      "perfectCSI": true/false/null,
      "confidence": "high/medium/low"
    }
  },
  
  "extractionSummary": {
    "totalParamsExtracted": <number>,
    "totalParamsRequired": 20,
    "extractionRate": <percentage 0-100>,
    "missingCriticalParams": ["list of missing but essential params"],
    "canRunSimulation": true/false,
    "simulationReadinessScore": <0-100>
  },
  
  "sourceReferences": [
    {
      "param": "carrierFrequency",
      "page": <number>,
      "quote": "exact quote from paper"
    }
  ]
}

EXTRACTION RULES:
1. Extract EXACT numerical values - do not guess or use typical values
2. If a parameter is not found, set to null
3. Include page number and quote for each extracted value
4. Calculate extractionRate = (totalParamsExtracted / totalParamsRequired) * 100
5. canRunSimulation = true only if ALL critical params are present:
   - carrierFrequency
   - bandwidth
   - txAntennas OR rxAntennas
   - channelModel.type
   - At least one SNR value

Return ONLY valid JSON.`, language);
