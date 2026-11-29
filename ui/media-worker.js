self.onmessage=async({data})=>{
  const {image,box,width,height}=data;
  try{
    const canvas=new OffscreenCanvas(width,height),context=canvas.getContext('2d');context.imageSmoothingQuality='high';context.drawImage(image,box.x,box.y,box.w,box.h,0,0,width,height);
    const blob=await canvas.convertToBlob({type:'image/png'});self.postMessage({blob});
  }catch(error){self.postMessage({error:error.message});}finally{image.close();}
};
