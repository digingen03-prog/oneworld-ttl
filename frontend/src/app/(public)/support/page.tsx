import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Mail, Phone, Clock, FileQuestion } from 'lucide-react';

export default function SupportPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-12">
      <div className="text-center space-y-3">
        <h1 className="text-3xl font-extrabold text-slate-900">
          Customer & Partner Support
        </h1>
        <p className="text-sm text-slate-600 max-w-lg mx-auto">
          Need assistance with a flight booking, wallet allocation, or corporate billing? Our dedicated operations desk is available 24/7.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="text-center p-6 space-y-3">
          <div className="w-10 h-10 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center mx-auto">
            <Phone className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-slate-900 text-sm">Emergency Desk</h3>
          <a
            href="tel:+911140008888"
            className="text-xs font-medium text-brand-700 hover:underline block"
          >
            +91 11 4000 8888
          </a>
          <span className="text-[10px] text-emerald-600 font-semibold block">Available 24/7</span>
        </Card>

        <Card className="text-center p-6 space-y-3">
          <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
            <Mail className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-slate-900 text-sm">Email Operations</h3>
          <a
            href="mailto:support@oneworldtours.in"
            className="text-xs font-medium text-brand-700 hover:underline block break-all"
          >
            support@oneworldtours.in
          </a>
          <span className="text-[10px] text-slate-400 block">Response within 30 mins</span>
        </Card>

        <Card className="text-center p-6 space-y-3">
          <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
            <Clock className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-slate-900 text-sm">B2B Financial Desk</h3>
          <a
            href="mailto:accounts@oneworldtours.in"
            className="text-xs font-medium text-brand-700 hover:underline block break-all"
          >
            accounts@oneworldtours.in
          </a>
          <span className="text-[10px] text-slate-400 block">Mon - Sat (9 AM - 7 PM)</span>
        </Card>
      </div>
    </div>
  );
}
