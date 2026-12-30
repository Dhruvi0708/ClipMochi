self.onmessage = async ({data:{audio,language,wordTiming}}) => {
  const progress = message => self.postMessage({type:'progress',message});
  try {
    progress('Loading the speech model. The first run can take a minute or two…');
    const {pipeline,env} = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
    env.allowLocalModels = false;
    env.backends.onnx.wasm.numThreads = 1;
    const transcribe = await pipeline('automatic-speech-recognition','Xenova/whisper-tiny',{
      device:'wasm',
      dtype:'q8'
    });
    progress('Listening for speech and timing subtitles…');
    const options = {
      task:'transcribe',
      ...(language !== 'auto' && {language}),
      chunk_length_s:28,
      stride_length_s:4
    };
    if (wordTiming) {
      try {
        const result = await transcribe(audio,{...options,return_timestamps:'word'});
        if (result.chunks?.some(chunk => chunk.text?.trim() && chunk.timestamp?.length === 2 && chunk.timestamp.every(Number.isFinite))) {
          self.postMessage({type:'result',chunks:result.chunks,wordTiming:true});
          return;
        }
      } catch { /* Some model or runtime configurations support segment timing only. */ }
      progress('Word alignment is unavailable. Timing caption segments instead…');
    }
    const result = await transcribe(audio,{...options,return_timestamps:true});
    self.postMessage({type:'result',chunks:result.chunks ?? [],wordTiming:false});
  } catch (error) {
    console.error('Speech engine error',error);
    self.postMessage({type:'error',message:'The speech model could not finish. Check your connection and try again. You can still add subtitles by hand or import an SRT.'});
  }
};
