import assert from "node:assert/strict";
import test from "node:test";
import { ANALYSIS_TAXONOMY, analyzeResearch } from "../lib/integrated-analysis";
import type { Paper } from "../lib/types";

const generation = ANALYSIS_TAXONOMY.directions.find((d) => d.id === "generation")!.pattern;
const diffusion = ANALYSIS_TAXONOMY.methods.find((d) => d.id === "diffusion")!.pattern;

test("MRI acquisition, tissue models and isolated mentions of diffusion do not imply generation", () => {
  for (const text of [
    "Segmentation of stroke lesions in diffusion MRI with clinical validation.",
    "Models were trained on diffusion-weighted imaging (DWI), T1 and FLAIR.",
    "Diffusion tensor imaging, apparent diffusion coefficients and diffusion kurtosis imaging.",
    "Noise correction before diffusion modelling.",
    "MR diffusion models for estimating tissue parameters.",
    "Three diffusion models were fitted to DWI signals for glioma classification.",
    "A method for denoising diffusion MRI data reconstructed with SoS.",
    "Denoising diffusion-weighted images for brain segmentation.",
    "Diffusion tensor MRI was denoised before estimating tissue diffusion model parameters.",
    "Patient-specific parameters of a mechanistic reaction-diffusion model can be inferred from a single biopsy.",
    "DWI denoising. Three diffusion models were fitted to DWI signals.",
    "Non-Gaussian diffusion models were compared in a prostate study.",
    "MRI classification using diffusion and perfusion.",
    "脑梗死扩散加权成像与表观扩散系数测量。",
    "去噪扩散加权成像，提高图像质量。",
    "反应扩散模型用于分析疾病进展。",
    "通过多种扩散模型拟合弥散加权成像信号，比较分割区域的组织参数。",
  ]) {
    assert.equal(diffusion.test(text), false, text);
    assert.equal(generation.test(text), false, text);
  }
});

test("generative model names and tasks survive MRI context and taxonomy serialization", () => {
  const restored = [generation, diffusion].map((p) => new RegExp(p.source, p.flags));
  for (const text of [
    "A diffusion model for MRI segmentation.",
    "Conditional diffusion models synthesize DWI and ADC maps.",
    "Diffusion-weighted MRI reconstruction with a diffusion transformer.",
    "We acquired DWI. A denoising diffusion probabilistic model reconstructs images.",
    "A denoising diffusion model for DWI reconstruction.",
    "We use a DDPM for image synthesis from diffusion MRI.",
    "在弥散加权成像中使用潜空间扩散模型进行图像合成。",
    "使用去噪扩散模型进行弥散加权成像重建。",
    "基于扩散模型的医学图像分割。",
  ]) {
    for (const rule of restored) assert.equal(rule.test(text), true, text);
  }
  for (const text of ["A GAN for DWI", "CycleGAN", "Generative adversarial networks", "生成对抗网络"])
    assert.equal(diffusion.test(text), true, text);
  assert.equal(generation.test("Cross-modality image translation of DWI sequences."), true);
  assert.equal(diffusion.test("Cross-modality image translation of DWI sequences."), false);
});

function paper(id: string, abstract: string): Paper {
  return {
    id,
    title: "Medical image segmentation",
    abstract,
    authors: [],
    affiliations: [],
    doi: null,
    source: "Europe PMC",
    sources: ["Europe PMC"],
    status: "published",
    publishedAt: "2026-03-01",
    updatedAt: null,
    firstSeenAt: "2026-03-01",
    venue: null,
    url: `https://example.org/${id}`,
    tasks: [],
    modalities: [],
    organs: [],
    methods: [],
    humanSignals: [],
    evidence: [],
    tracks: [],
    scope: "core",
    reviewStatus: "unreviewed",
    provenance: [],
  };
}

test("direct sentence evidence displaces weaker examples within the cap, independently of input order", () => {
  const joint = "A CNN improves brain segmentation robustness.";
  const papers = [
    ...["a", "b", "c"].map((id) => paper(id, "A CNN estimates brain lesion volume and robustness.")),
    paper("d", "A CNN detects lesions. " + joint),
    paper("e", joint),
  ];
  const run = (records: Paper[]) =>
    analyzeResearch({ papers: records, signals: [], asOf: "2026-10-01" }).directions.find(
      (d) => d.id === "segmentation",
    )!;
  const result = run(papers);
  assert.deepEqual(result, run([...papers].reverse()));
  for (const [facet] of Object.values(result.facets)) {
    assert.equal(facet.counts.paper, 5);
    assert.deepEqual(
      facet.evidence.map((e) => e.id),
      ["d", "e", "a"],
    );
    assert.equal(facet.evidence[0].excerpt, joint);
  }
});
