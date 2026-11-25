"""Create original, periodic, softly limited weather loops (no third-party recordings)."""
from pathlib import Path
import hashlib, json, wave
import numpy as np
ROOT=Path(__file__).resolve().parent.parent

def main():
 rate=22050;n=rate*40;rng=np.random.default_rng(87867)
 freq=np.fft.rfftfreq(n,1/rate)
 def noise(low,high):
  spectrum=np.fft.rfft(rng.normal(0,1,n));envelope=(freq/(freq+low))**2/(1+(freq/high)**4);envelope[0]=0
  y=np.fft.irfft(spectrum*envelope,n);return y/np.std(y)
 t=np.arange(n)/rate;bed=noise(160,3900);soft=noise(300,6000);rumble=noise(25,160)
 out=ROOT/'resources/ambience';out.mkdir(parents=True,exist_ok=True)
 for name in ('rain','drizzle','storm','hail'):
  y=.15*(soft if name=='drizzle' else bed)*(1+.10*np.sin(2*np.pi*t/40))
  if name=='drizzle':y*=.75
  if name=='storm':y+=.07*rumble*(.3+.7*np.sin(np.pi*t/40)**8)
  if name=='hail':
   hits=np.zeros(n)
   for _ in range(440):
    start=int(rng.integers(n));length=1200;u=np.arange(length)/rate
    drop=np.exp(-u*110)*np.sin(2*np.pi*(1000+rng.random()*1800)*u)*rng.uniform(.04,.10)
    np.add.at(hits,(start+np.arange(length))%n,drop)
   y+=hits
  y=.45*np.tanh(y/.45);path=out/(name+'.wav')
  with wave.open(str(path),'wb') as stream:
   stream.setparams((1,2,rate,0,'NONE','not compressed'));stream.writeframes((y*32767).astype('<i2').tobytes())
  print(name,path.stat().st_size,hashlib.sha256(path.read_bytes()).hexdigest(), 'peak',round(float(np.max(np.abs(y))),3))
if __name__=='__main__':main()
