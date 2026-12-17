import * as T from 'three'
import earthUrl from '@/assets/earth/earth_snow.jpg'
import cloudsUrl from '@/assets/earth/earth_clouds.jpeg'
import lightsUrl from '@/assets/earth/BlackMarble_2016_01deg.jpg'
import { sunlight, north } from './cosmos'
import { RADIUS } from '../../constants'

export const radius = RADIUS - 1
const vertexShader = `
  varying vec3 point;
  varying vec2 coord;
  void main(){
    point=(modelMatrix*vec4(position,1.)).xyz;
    coord=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
  }`

export function createEarth(loader: T.TextureLoader, time: T.IUniform<number>, power: T.IUniform<number>) {
  const globe = new T.Group()
  const uniforms = {
    albedo: { value: loader.load(earthUrl) }, cloudMap: { value: loader.load(cloudsUrl) },
    night: { value: loader.load(lightsUrl) }, sun: { value: sunlight }, pole: {value:north}, time, power,
    radius: { value: radius },
  }
  const surface = new T.Mesh(new T.SphereGeometry(radius,256,128),new T.ShaderMaterial({
    uniforms, vertexShader, side: T.FrontSide, transparent:false, depthWrite:true,
    fragmentShader: `
      uniform sampler2D albedo,cloudMap,night;
      uniform vec3 sun,pole;
      uniform float time,power,radius;
      varying vec3 point;
      varying vec2 coord;
      void main(){
        vec3 N=normalize(point);
        vec3 V=normalize(cameraPosition-point);
        vec2 uv=coord;
        vec3 base=texture2D(albedo,uv).rgb;
        vec2 cloudUv=vec2(fract(uv.x+.00032*time),uv.y);
        float clouds=texture2D(cloudMap,cloudUv).r;
        vec3 nightSide=texture2D(night,uv).rgb;
        float city=max(0.,nightSide.r-nightSide.b*.74-.018);
        vec3 windows=vec3(1.,.617,.268)*pow(city,.79)*.93;
        float south=dot(-pole,N);
        float cap=smoothstep(.931,.963,south+.048*(base.r-.5));
        vec3 ice=mix(base*vec3(.93,.97,1.),vec3(.91,.958,1.),cap*.72);
        vec3 terrain=mix(ice,vec3(.91,.967,1.),clouds*.88);
        float facing=clamp(dot(N,V),0.,1.);
        float edge=1.-facing;
        float light=dot(N,sun);
        float day=smoothstep(-.19,.35,light);
        float shadow=texture2D(cloudMap,cloudUv+vec2(-.001,.0013)).r;
        terrain*=1.-.48*max(0.,shadow-clouds);
        float skylight=smoothstep(-.37,.2,light);
        vec3 lit=terrain*(vec3(.158,.187,.217)+vec3(.96,.968,.982)*pow(max(light,0.),.61));
        lit+=vec3(.084,.096,.119)*skylight*terrain.b;
        lit+=vec3(.124,.127,.125)*cap*skylight;
        lit+=vec3(.047,.068,.083)*smoothstep(.07,.9,-south)*power*(clouds+.28);
        // Micro-relief on the ice comes into view beneath the cloud deck.
        float low=1.-smoothstep(37.,49.,length(cameraPosition));
        vec2 ground=.12+.76*abs(2.*fract(coord*vec2(36.,19.)) - 1.);
        float grain=texture2D(cloudMap,ground).r;
        lit+=vec3(.038,.068,.097)*low*(.14+grain);
        // Grade only reflected light. Keep the emissive stations, city lights
        // and plasma on independent exposures so they read against the ice.
        float luma=dot(lit,vec3(.2126,.7152,.0722));
        lit=mix(vec3(luma),lit,.46)*mix(.76,.59,smoothstep(.025,.78,luma));
        lit+=windows*(1.-day)*(.73-.45*clouds);
        lit+=vec3(.125,.173,.217)*pow(edge,2.9)*(.31+day);
        lit+=vec3(.40,.53,.635)*pow(edge,10.)*(.23+.58*day+.045*power);
        float dawn=exp(-length(-V-sun)*12.);
        lit+=vec3(1.12,.628,.302)*dawn*(.1+pow(edge,2.)*1.6);
        // Preserve relief on the sunlit ice shelf without clipping to flat white.
        vec3 highlights=max(lit-.68,0.);
        lit=min(lit,vec3(.68))+.315*(1.-exp(-highlights*3.));
        gl_FragColor=vec4(lit,1.);
      }`,
  }))
  surface.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),north)
  surface.rotateY(-.58)
  surface.renderOrder=1
  globe.add(surface)
  const air = new T.Mesh(new T.SphereGeometry(radius*1.17,192,96),new T.ShaderMaterial({
    vertexShader, uniforms, side: T.BackSide, depthWrite: false,
    transparent: true, blending: T.AdditiveBlending,
    fragmentShader: `
      varying vec3 point;
      uniform vec3 sun,pole;
      uniform float radius,power;
      void main() {
        vec3 V=normalize(cameraPosition-point);
        if(dot(cameraPosition,V)<=0.) discard;
        vec3 tangent=point-dot(point,V)*V;
        float h=length(tangent)/radius-1.;
        float k=smoothstep(0.,2.,length(cameraPosition)-radius);
        float bright=.24+.42*smoothstep(-.15,.44,dot(normalize(tangent),sun));
        float glow=.54*exp(-max(0.,h)*211.)+.31*exp(-max(0.,h)*62.)+.15*exp(-max(0.,h)*20.);
        vec3 c=mix(vec3(.17,.28,.408),vec3(.78,.89,.98),exp(-max(0.,h)*260.));
        c+=vec3(1.8,.83,.26)*exp(-length(-V-sun)*17.);
        gl_FragColor=vec4(c,k*bright*glow*(1.+power*.08));
      }`,
  }))
  air.renderOrder=2
  globe.add(air)
  return globe
}
