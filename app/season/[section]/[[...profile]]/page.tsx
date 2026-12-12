import { notFound } from 'next/navigation'
import Dashboard from '../../../components/Season'

export default async function Page({params}: {params: Promise<{section:string, profile?:string[]}>}) {
  const {section,profile} = await params
  if (!['overview','drivers','teams','races','weekend','simulator'].includes(section) ||
      (profile && (profile.length > 1 || !['teams','drivers','weekend'].includes(section)))) notFound()
  return <Dashboard section={section} id={profile?.[0]}/>
}
