import './App.css';
import { Route, Routes, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import ScrollToTop from './components/ScrollToTop';
import Home from './components/Home';
import About from './components/About';
import Services from './components/Services';
import Contact from './components/Contact';
import Support from './components/Support';
import Footer from './components/Footer';
import Project from './components/Project';
import ProjectDetail from './components/ProjectDetail';
import TimingoFlow from './components/TimingoFlow';
import JobFinder from './components/JobFinder';
import Reminders from './components/Reminders';
import CompliCheck from './components/CompliCheck';
import NotFound from './components/NotFound';
import DigitalLibrary from './components/DigitalLibrary';
import SiteAdmin from './components/SiteAdmin';
import { SiteProvider, ManagedSitePage, useSiteContent, SITE_PAGES } from './siteContent';


function SiteShell() {
  const site = useSiteContent();
  const { pathname } = useLocation();
  const isStandaloneTool = pathname.startsWith('/reminders') || pathname.startsWith('/digital-income') || pathname.startsWith('/admin');

  return (
    <div className="App">
      {!isStandaloneTool && <Navbar/>}
      {!isStandaloneTool && site.announcement && <div className="site-announcement">{site.announcement}</div>}
      <style>{Object.entries(SITE_PAGES).filter(([key]) => site.pages?.[key]?.enabled === false).map(([, path]) => `a[href="${path}"]{display:none!important}`).join('')}</style>
      <ScrollToTop />
      <ManagedSitePage>
      <Routes>
         <Route path='/admin' element={<SiteAdmin/>}/>
         <Route path='/digital-income' element={<DigitalLibrary/>}/>
         <Route path='/' element={<Home/>}/>
         <Route path='/about' element={<About/>}/>
         <Route path='/services' element={<Services/>}/>
         <Route path='/contact' element={<Contact/>}/>
         <Route path='/support' element={<Support/>}/>
         <Route path='/projects' element={<Project/>}/>
         <Route path='/projects/:id' element={<ProjectDetail/>} />
         <Route path='/timingoflow' element={<TimingoFlow/>} />
         <Route path='/complicheck' element={<CompliCheck/>} />
         <Route path='/jobs' element={<JobFinder/>} />
         <Route path='/reminders' element={<Reminders/>} />
        <Route path='*' element={<NotFound/>} />
      </Routes>
      </ManagedSitePage>
      {!isStandaloneTool && <Footer/>}
    </div>
  );
}
function App() { return <SiteProvider><SiteShell /></SiteProvider>; }
export default App;
