"""南极航线 / Polar Transit. Original score, 120 BPM in D minor.
Requires sound-studio/scripts on PYTHONPATH, VSCO 2 CE SFZ instruments
CelloEnsSpic, FHornSus, TromboneSus and ViolinEnsSusVib in SOUND_SAMPLE_DIR.
"""
import numpy as np
import sound_kit as sk
from scipy import signal
from functools import lru_cache
sr=48000
R=np.random.default_rng(39406)
tau=2*np.pi
def tm(d): return np.arange(round(sr*d))/sr
def peak(x): return x/max(np.max(abs(x)),1e-6)
def hz(m): return 440*2**((m-69)/12)
def env(t,a,r): return np.minimum(t/a,1)*np.minimum((t[-1]-t)/r,1)
def filt(x,b,mode='lowpass',order=2):
    return signal.sosfilt(signal.butter(order,b,mode,fs=sr,output='sos'),x)
def snd(bus,x,at,db,pan=0):
    x=np.asarray(x,dtype=np.float32)
    if x.ndim==1: x=np.stack([x,x])
    sk.place(bus,sk.pan(peak(x),pan),at,db)
orchestra,metal,drums,bed,fx=[sk.timeline(66) for _ in range(5)]
A=sk.Session(66,bpm=120)
inst={s:sk.load(s+'.sfz',engine='sampler') for s in ('FHornSus','TromboneSus','CelloEnsSpic','ViolinEnsSusVib')}
@lru_cache(None)
def sample(name,n,d,vel):
    raw=sk.render(inst[name],[(n,0.,d,vel)],tail=.42)
    return sk.fade(sk.trim(raw,threshold=.008),.006,.13)
def voice(part,n,at,d,db,pan=0,vel=95):
    pre={'FHornSus':.083,'TromboneSus':.05,'CelloEnsSpic':.044,'ViolinEnsSusVib':.24}[part]
    snd(orchestra,sample(part,n,d,vel),max(0,at-pre),db,pan)
def pad(notes,at,d,db):
    t=tm(d)
    z=np.zeros((2,len(t)))
    for i,k in enumerate(notes):
        for side in [0,1]:
            for j in range(3):
                v=hz(k)*(1+(.0026*(j-1)+.00076*(side-.5)))
                ph=tau*(t*v+.0046*np.sin(3.17*t+i)+R.random())
                z[side]+=(np.sin(ph)+.36*np.sin(2*ph)+.173*np.sin(3*ph)+.1*np.sin(5*ph))/(1+i*.19)
    snd(bed,filt(z,1840)*env(t,.57,1.13),at,db)
def iron(at,n,db,length=.82,pan=0):
    t=tm(length)
    z=np.zeros(len(t))
    for p,s in zip([1,1.492,2.759,4.107,5.805,8.06,11.7,16.03],[1,.43,.5,.33,.28,.2,.109,.064]):
        z+=s*np.cos(tau*hz(n)*p*t+R.uniform(0,1))*np.exp(-t*(5+.55*p)/length)
    z+=.46*filt(R.normal(size=len(t)),[1300,9300],'bandpass')*np.exp(-t*56)
    snd(metal,np.tanh(z*1.4)*env(t,.001,.05),at,db,pan)
def piston(at,db,pitch=46):
    t=tm(.85)
    phase=tau*(pitch*t+3.9*(1-np.exp(-t*38))+.33*(1-np.exp(-t*320)))
    z=np.sin(phase)+.31*np.sin(phase*2.003)+.11*np.sin(phase*3.35)
    z+=.55*filt(R.normal(size=len(t)),4000)*np.exp(-t*80)
    snd(drums,np.tanh(z*2)*np.exp(-7.3*t)*env(t,.001,.09),at,db)
def diesel(at,n,d,db):
    t=tm(d)
    p=t*hz(n)*tau
    z=np.sin(p)+.62*np.sin(2*p+.19)+.28*np.sin(3*p)+.16*np.sin(4*p+.14*np.sin(11*t))
    z=np.tanh(z*1.12)*(.77+.23*np.exp(-4*t))
    snd(bed,z*env(t,.037,.12),at,db)
def strike(at,db,seed):
    snd(fx,sk.impact(size=1.38,bright=.41,seed=seed,space=.32),at,db)
    piston(at,db-1)
    iron(at+.005,38,db-5,1.4,-.2)
    iron(at+.032,45,db-9,1.27,.3)
# Cold start, a slowly answering horn, then a tightly gated engine rhythm.
for i,(at,n,notes) in enumerate([
 (0,26,[38,45,52,57]),(4,26,[38,45,53,60]),(8,22,[46,53,57,62]),
 (10,24,[48,55,62,64]),(12,26,[38,45,50,53]),(16,27,[39,46,50,55]),
 (18,21,[45,52,58,61]),(20.85,26,[38,45,53,57]),(22,22,[46,53,57,62]),
 (24,26,[38,45,52,53,57]),(26,24,[48,55,60,64]),(28,22,[46,53,57,62]),(30,26,[38,45,52,57])]):
    d=[4,4,2,2,4,2,2.47,1.15,2,2,2,2,2.14][i]
    pad(notes,max(0,at-.33),d+1.23,-18 if at<8 else -16)
    diesel(at,n,d,-14 if at<8 else -12.7)
for at,n,d,db in [(.35,57,1.6,-19),(2.25,62,1.5,-17),(4.1,64,.75,-17),(5,65,1.55,-16),
 (8,62,1.31,-13),(9.5,60,.38,-15),(10,55,1.7,-14),(12.08,57,1.55,-14),(14,62,1.52,-13),
 (16.04,63,1.32,-13),(17.53,62,.4,-15),(18,61,1.9,-12),(20.85,62,1.01,-10),
 (22,65,.97,-11),(23,69,.79,-11),(24,69,1.88,-11),(26,67,1.3,-13),(27.5,64,.48,-14),
 (28,65,1.55,-14),(30,62,1.46,-19)]:
    voice('FHornSus',n,at,d,db,-.22,108)
for at,n,d in [(4,38,1.54),(8,46,1.4),(10,43,1.45),(12.07,38,1.7),(16,39,1.32),
               (18,45,1.76),(20.85,38,.97),(22,46,1.35),(24,50,1.78),(26,48,1.64),(28,46,1.5)]:
    voice('TromboneSus',n,at,d,-14 if at<18 else -11.5,.19,101)
for at,n,d,db in [(.25,69,3.8,-25),(3.82,72,2.7,-23),(6.5,74,1.49,-20),
  (8,77,1.7,-19),(10,76,1.88,-18),(12,74,2.26,-17),(14.15,69,1.66,-18),
  (16,70,1.75,-15),(18,73,1.68,-15),(19.8,76,.64,-17),(20.85,77,1.13,-15),
  (22,81,1.73,-15),(24,81,1.85,-14),(26,79,1.7,-16),(28,77,1.75,-17),(30,76,1.74,-22)]:
    voice('ViolinEnsSusVib',n,at,d,db,.36)
# Col legno-like relay: spiccato and a metal flywheel, 3+3+2 accents.
for bar,root in enumerate([38,38,38,38,46,48,38,38,39,45,38,46,38,48,46,38]):
    for j in range(8):
        at=A.bar(bar)+A.beat(.5*j)
        if at<4 or at>29.9 or 20.3<at<21.0: continue
        if at<8 and j%2:continue
        hit=j in [0,3,6]
        n=root+[0,7,12,0,7,12,7,0][j]
        voice('CelloEnsSpic',n,at+R.uniform(-.007,.007),.185,-14.7-(0 if hit else 5)-(4 if at<8 else 0),-.29,106 if hit else 82)
        if hit and at not in (8,12,16,24): piston(at,-10.4 if at<24 else -12,54 if j else 43)
        if 5<=at<24 and j%2: iron(at,52+j,-23+R.uniform(-1.8,2),.29,R.uniform(-.6,.6))
for i,(at,db) in enumerate([(0,-9),(6.35,-11),(8,-6.3),(12.07,-5.3),(16,-5.8),(18.9,-7.6),(20.85,-2.7),(24,-3.7),(28,-10)]):
    strike(at,db,223+i)
for at in [1.5,3.5,5.5,7.25,11.25,14.25,16.22,17.18,17.46,18.09,19.5,19.75,20.,20.125,20.25,21.6,22.75,23.5]:
    iron(at,45 if at<8 else 50,-17 if at<8 else -12,.7,.22)
for end,d,db in [(6.35,2.1,-14),(8,1.18,-16),(12.07,2.82,-11),(16,2.26,-13),(18.9,1.5,-14),(20.85,2.36,-10),(24,2.45,-10)]:
    snd(fx,sk.whoosh(seconds=d,f0=120,f1=3750,peak=.78,sweep=.9,seed=int(end*32)),end-d*.83,db)
snd(fx,sk.riser(3.55,80,5300,tone=.16,seed=59),17,-12)
# 16-bar quieter voyage loop. Let each distant strike answer the preceding one.
for i,(n,notes) in enumerate([(26,[38,45,52,57]),(22,[46,53,57,62]),(24,[48,55,62,64]),(26,[38,45,53,57]),
        (26,[38,45,52,57]),(29,[41,48,57,60]),(24,[36,43,50,55]),(26,[38,45,52,57])]):
    at=32+i*4
    pad(notes,at-.46,5.34,-20)
    diesel(at,n,3.96,-20)
    for j in [0,1.5,3.25]:
        piston(at+j,-19 if j==0 else -24,42)
    iron(at+1.5,57 if i%2==0 else 62,-25,1.4,.41*(-1)**i)
    if i in [1,2,4,5,6]:
        voice('ViolinEnsSusVib',[69,74,76,69,69,72,67,69][i],at+.29,2.86,-22,.36)
for at,n in [(34,57),(36,62),(40,60),(42,55),(44,57),(50,57),(52,60),(56,55),(58,60)]:
    voice('FHornSus',n,at,1.65,-21,-.22,89)
# A single industrial hall for orchestra and percussion.
air=filt(orchestra*.39+metal*.44+fx*.15,185,'highpass')
wash=sk.reverb(air,seconds=3.3,damp=.53,wet=1.,predelay=.028,seed=6,tail=False)
mix=bed+orchestra+drums+metal+fx+wash
t=tm(66)
for at,amount in [(8,.45),(12.07,.57),(16,.42),(20.85,.86),(24,.64)]:
    mix*=np.interp(t,[at-.34,at-.105,at-.015,at],[1,1-amount,1-amount,1])
mix=filt(mix,24,'highpass')
mix=np.tanh(mix*.94)
# Equal-power splice into the repeat. The first and last samples at the
# loop boundary come from adjacent frames of the same continuous signal.
fade=round(sr*1.6)
phase=np.linspace(0,np.pi/2,fade)
mix[:,64*sr-fade:64*sr]=mix[:,64*sr-fade:64*sr]*np.cos(phase)+mix[:,32*sr-fade:32*sr]*np.sin(phase)
mix=peak(mix[:,:64*sr])*.68
sk.write('score-mix.wav',mix)
print('Mix written',mix.shape)
