import * as T from 'three'
import galaxyUrl from '@/assets/universe.png'

export const sunlight = new T.Vector3(-.674, .178, -.715).normalize()

// The camera and stations share the same Earth-centred frame. +north is aft.
export const north = new T.Vector3(.913,.055,-.409).normalize()

export function createCosmos(loader: T.TextureLoader) {
  const sky = new T.Mesh(new T.SphereGeometry(1, 32, 24), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, depthTest: false,
    uniforms: {
      galaxy: { value: loader.load(galaxyUrl) },
      sun: { value: sunlight }, station: { value: false },
    },
    vertexShader: `
      varying vec3 dir;
      void main(){
        dir = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix)*position, 1.)).xyww;
      }`,
    fragmentShader: `
      varying vec3 dir;
      uniform sampler2D galaxy;
      uniform vec3 sun;
      uniform bool station;
      float hash(vec2 p) {
        vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
        q+=dot(q,q.yzx+19.19);
        return fract((q.x+q.y)*q.z);
      }
      float stars(vec2 uv, float density) {
        vec2 p=floor(uv);
        float seed=hash(p);
        vec2 d=fract(uv)-.14-.72*vec2(hash(p+11.),hash(p+73.));
        float r=dot(d,d);
        return step(density,seed)*(exp(-r*175.)+.10*exp(-r*19.))*seed;
      }
      vec2 shell(vec3 p) {
        return vec2(atan(p.x,-p.z)*.15915494,asin(clamp(p.y,-1.,1.))*.3183099)+.5;
      }
      void main(){
        vec3 v=normalize(dir);
        vec3 e=normalize(vec3(.43,.90,.12));
        vec3 axis=normalize(cross(e,vec3(0.,0.,-1.)));
        vec2 uv=shell(vec3(dot(v,axis),dot(v,e),dot(v,cross(axis,e))));
        vec3 dust=texture2D(galaxy,uv).rgb;
        float st=stars(uv*640.,.961)+stars(uv*1180.,.935)*.44;
        vec3 col=vec3(.008,.016,.034)+pow(dust,vec3(2.05))*vec3(.45,.55,.68);
        col+=vec3(.70,.8,.93)*st;
        if(station){
          float h=max(0.,v.y+.06);
          col=mix(col,vec3(.112,.191,.269),.78*exp(-h*7.));
        } else {
          float d=length(v-sun);
          col+=vec3(1.,.72,.45)*(.24*exp(-d*7.)+.68*exp(-d*43.)+2.*exp(-d*162.));
        }
        gl_FragColor=vec4(col,1.);
      }`,
  }))
  sky.frustumCulled=false
  sky.renderOrder=-100
  return sky
}
