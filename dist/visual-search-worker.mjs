const modelId = 'Xenova/clip-vit-base-patch32';
const options = {device:'wasm',dtype:'q8'};
let library;
let textEncoder;
let frameEncoder;

async function loadLibrary() {
  const transformers = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
  transformers.env.allowLocalModels = false;
  transformers.env.backends.onnx.wasm.numThreads = 1;
  return transformers;
}

function unitVector(tensor) {
  let squaredLength = 0;
  for (const value of tensor.data) squaredLength += value*value;
  const length = Math.sqrt(squaredLength);
  if (!length || !Number.isFinite(length)) throw new Error('Invalid visual search embedding.');
  return Float32Array.from(tensor.data,value => value/length);
}

self.onmessage = async ({data}) => {
  try {
    const {AutoTokenizer,CLIPTextModelWithProjection,AutoProcessor,CLIPVisionModelWithProjection,RawImage} =
      await (library ??= loadLibrary());
    let vector;
    if (data.type === 'query') {
      textEncoder ??= await Promise.all([
        AutoTokenizer.from_pretrained(modelId),
        CLIPTextModelWithProjection.from_pretrained(modelId,options)
      ]);
      const [tokenizer,model] = textEncoder;
      const tokens = tokenizer([data.query],{padding:true,truncation:true});
      vector = unitVector((await model(tokens)).text_embeds);
    } else {
      frameEncoder ??= await Promise.all([
        AutoProcessor.from_pretrained(modelId),
        CLIPVisionModelWithProjection.from_pretrained(modelId,options)
      ]);
      const [processor,model] = frameEncoder;
      const image = new RawImage(new Uint8ClampedArray(data.pixels),data.size,data.size,4).rgb();
      vector = unitVector((await model(await processor(image))).image_embeds);
    }
    self.postMessage({vector},[vector.buffer]);
  } catch (error) {
    console.error('Visual search model error',error);
    self.postMessage({error:true});
  }
};
