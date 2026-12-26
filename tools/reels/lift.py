import subprocess,sys,numpy as np
f,L=sys.argv[1],float(sys.argv[2]);x=np.frombuffer(subprocess.run(['ffmpeg','-nostdin','-v','error','-i',f,'-ac','1','-ar','22050','-f','f32le','-'],capture_output=True).stdout,np.float32)
w=2048;h=220;e=np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x,w)[::h]*np.hanning(w)))[:,2:13].sum(1);t=(np.arange(len(e))*h+w/2)/22050;s=3*L
print(f,'website at',round(s,2),'s | bass before',round(e[(t>s-1.2)&(t<s-.08)].mean()),'after',round(e[(t>s)&(t<s+1.2)].mean()),'| quiet gaps:',int(sum(np.sqrt((x[i:i+11025]**2).mean())<.01 for i in range(0,len(x)-33075,11025))))
